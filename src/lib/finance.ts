import { ratio } from "./metrics";
export type DreRow = { month: string; dre_group: string; category: string; amount: number };
export type DreLine = { key: string; label: string; kind: "group" | "total"; months: Record<string, number>; total: number; pct: number | null; detail: { label: string; total: number }[] };
const r2 = (v: number) => Math.round(v * 100) / 100;
const VAR = ["terceiros", "comissoes", "custo_variavel"], FIX = ["folha", "pro_labore", "ferramentas", "despesa_fixa", "marketing_vendas"];
export const GROUP_LABEL: Record<string, string> = { receita_recorrente: "Receita recorrente", receita_avulsa: "Receita avulsa", impostos: "Impostos", terceiros: "Terceiros", comissoes: "Comissões", custo_variavel: "Outros custos variáveis", folha: "Folha de pagamento", pro_labore: "Pró-labore", ferramentas: "Ferramentas", despesa_fixa: "Despesas fixas", marketing_vendas: "Marketing e vendas", nao_operacional: "Resultado não operacional" };
export function summarize(g: Record<string, number>) {
  const s = (l: string[]) => l.reduce((t, k) => t + (g[k] ?? 0), 0);
  const gross = s(["receita_recorrente", "receita_avulsa"]), net = gross - (g.impostos ?? 0), contribution = net - s(VAR), operating = contribution - s(FIX), final = operating + (g.nao_operacional ?? 0);
  return { gross: r2(gross), net: r2(net), contribution: r2(contribution), operating: r2(operating), final: r2(final), costs: r2(s(VAR) + s(FIX)), acquisition: r2(g.marketing_vendas ?? 0), contributionPct: ratio(contribution, net), operatingPct: ratio(operating, net) };
}
/** DRE gerencial. Cada linha de total é calculada mês a mês; percentuais são sobre a receita líquida. */
export function buildDre(rows: DreRow[], months: string[]): DreLine[] {
  const by: Record<string, Record<string, number>> = Object.fromEntries(months.map((m) => [m, {}])); const det: Record<string, Map<string, number>> = {};
  for (const r of rows) { (by[r.month] ??= {})[r.dre_group] = (by[r.month][r.dre_group] ?? 0) + r.amount; const d = (det[r.dre_group] ??= new Map()); d.set(r.category, (d.get(r.category) ?? 0) + r.amount); }
  const sums = Object.fromEntries(months.map((m) => [m, summarize(by[m])])); const all: Record<string, number> = {}; for (const r of rows) all[r.dre_group] = (all[r.dre_group] ?? 0) + r.amount;
  const tot = summarize(all);
  const g = (k: string, neg = true): DreLine => { const sg = neg ? -1 : 1; return { key: k, label: GROUP_LABEL[k], kind: "group", months: Object.fromEntries(months.map((m) => [m, r2(sg * (by[m][k] ?? 0))])), total: r2(sg * (all[k] ?? 0)), pct: ratio(sg * (all[k] ?? 0), tot.net), detail: [...(det[k] ?? [])].map(([label, v]) => ({ label, total: r2(sg * v) })) }; };
  const t = (k: "gross" | "net" | "contribution" | "operating" | "final", label: string): DreLine => ({ key: k, label, kind: "total", months: Object.fromEntries(months.map((m) => [m, sums[m][k]])), total: tot[k], pct: ratio(tot[k], tot.net), detail: [] });
  return [g("receita_recorrente", false), g("receita_avulsa", false), t("gross", "Receita bruta"), g("impostos"), t("net", "Receita líquida"), ...VAR.map((k) => g(k)), t("contribution", "Margem de contribuição"), ...FIX.map((k) => g(k)), t("operating", "Resultado operacional"), g("nao_operacional", false), t("final", "Resultado final")];
}

export type ProfitFacts = { method: "receita" | "horas" | "igual"; shared: Record<string, number>; clients: { id: string; name: string; status: string; groups: Record<string, number>; minutes: number; labor: number; uncosted: number; plan_hours: number | null; out_of_scope: number }[] };
export type Profit = ReturnType<typeof profitability>["rows"][number];
/**
 * Rentabilidade por cliente. A mão de obra apontada em horas já é parte da folha: por isso ela é descontada da folha antes do rateio, para não contar duas vezes.
 */
export function profitability(f: ProfitFacts, months: number) {
  const rev = (c: ProfitFacts["clients"][number]) => (c.groups.receita_recorrente ?? 0) + (c.groups.receita_avulsa ?? 0);
  const active = f.clients.filter((c) => rev(c) > 0 || c.minutes > 0 || Object.values(c.groups).some((v) => v > 0));
  const labor = active.reduce((t, c) => t + c.labor, 0), taxes = f.shared.impostos ?? 0, payroll = (f.shared.folha ?? 0) + (f.shared.pro_labore ?? 0);
  const pool = r2(Object.entries(f.shared).filter(([k]) => !["impostos", "folha", "pro_labore"].includes(k)).reduce((t, [, v]) => t + v, 0) + Math.max(0, payroll - labor));
  const totalRev = active.reduce((t, c) => t + rev(c), 0), totalMin = active.reduce((t, c) => t + c.minutes, 0);
  let method = f.method; if (method === "horas" && !totalMin) method = "receita"; if (method === "receita" && !totalRev) method = "igual";
  const share = (c: ProfitFacts["clients"][number]) => (method === "receita" ? rev(c) / totalRev : method === "horas" ? c.minutes / totalMin : 1 / active.length);
  const rows = active.map((c) => {
    const revenue = rev(c), tax = (c.groups.impostos ?? 0) + (totalRev ? (taxes * revenue) / totalRev : 0), third = c.groups.terceiros ?? 0, tools = c.groups.ferramentas ?? 0, commission = c.groups.comissoes ?? 0;
    const other = ["custo_variavel", "folha", "pro_labore", "despesa_fixa", "marketing_vendas"].reduce((t, k) => t + (c.groups[k] ?? 0), 0);
    const net = revenue - tax, contribution = net - c.labor - third - tools - commission - other, indirect = pool * share(c), result = contribution - indirect, hours = c.minutes / 60, plan = c.plan_hours ? c.plan_hours * months : null;
    const margin = ratio(result, net); const flags: string[] = [];
    if (revenue > 0 && result < 0) flags.push("deficitario"); else if (margin != null && margin < 0.15) flags.push("reajuste");
    if (plan && hours > plan * 1.1) flags.push("horas"); if (c.out_of_scope > 0) flags.push("escopo");
    return { id: c.id, name: c.name, status: c.status, revenue: r2(revenue), tax: r2(tax), net: r2(net), labor: r2(c.labor), third: r2(third), tools: r2(tools), commission: r2(commission), other: r2(other), contribution: r2(contribution), contributionPct: ratio(contribution, net), indirect: r2(indirect), result: r2(result), margin, hours: Math.round(hours * 10) / 10, plan, perHour: ratio(revenue, hours), uncosted: c.uncosted, outOfScope: c.out_of_scope, flags };
  }).sort((a, b) => b.result - a.result);
  return { rows, pool, method, unallocated: active.length ? 0 : pool + taxes, uncosted: active.reduce((t, c) => t + c.uncosted, 0) };
}

/** LTV só com histórico: ao menos 3 meses de base, perda registrada e margem conhecida. */
export function ltv(ticket: number | null, contributionPct: number | null, history: { base: number; lost: number }[]) {
  const h = history.filter((x) => x.base > 0); const base = h.reduce((t, x) => t + x.base, 0), lost = h.reduce((t, x) => t + x.lost, 0);
  const churn = h.length >= 3 && lost > 0 ? lost / base : null;
  return { churn, value: ticket != null && contributionPct != null && contributionPct > 0 && churn ? (ticket * contributionPct) / churn : null };
}

// ───── Custos definidos e margem ─────
export type CostLine = { group: string; mode: "valor" | "pct"; value: number };
export type Margin = { revenue: number; taxes: number; variable: number; fixed: number; profit: number; margin: number | null };
const TOTAL = (revenue: number, taxes: number, variable: number, fixed: number): Margin => { const profit = r2(revenue - taxes - variable - fixed); return { revenue: r2(revenue), taxes: r2(taxes), variable: r2(variable), fixed: r2(fixed), profit, margin: ratio(profit, revenue) }; };
/** Um mês normal: receita recorrente menos os custos que o gestor definiu. */
export function plannedMargin(revenue: number, lines: CostLine[]): Margin {
  const sum = (f: (g: string) => boolean) => lines.filter((l) => f(l.group)).reduce((t, l) => t + (l.mode === "pct" ? (revenue * l.value) / 100 : l.value), 0);
  return TOTAL(revenue, sum((g) => g === "impostos"), sum((g) => VAR.includes(g)), sum((g) => g !== "impostos" && !VAR.includes(g)));
}
/** O mês corrente, pelo que está lançado. Tarifas e juros somam nos custos da empresa; rendimentos abatem. */
export function actualMargin(g: Record<string, number>): Margin {
  const s = (l: string[]) => l.reduce((t, k) => t + (g[k] ?? 0), 0); return TOTAL(s(["receita_recorrente", "receita_avulsa"]), g.impostos ?? 0, s(VAR), s(FIX) - (g.nao_operacional ?? 0));
}
