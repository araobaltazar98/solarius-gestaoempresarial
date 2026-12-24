/** Fórmulas dos indicadores. Regra: sem base para calcular → null ("Dados insuficientes"), nunca zero nem divisão por zero. */
export type ClientFact = { id: string; name: string; niche: string | null; status: string; owner_id: string | null; start: string | null; end: string | null; media: number | null; platforms: Record<string, number>; mrr_start: number | null; mrr_end: number | null };
export type Facts = {
  money: boolean; today: string; clients: ClientFact[];
  history: { month: string; mrr: number | null; active: number; base: number; new: number; lost: number }[];
  forecast: { month: string; committed: number; renewal: number }[] | null;
  expiring: { id: string; number: string; client_id: string; client: string; end: string; days: number; amount: number; auto_renew: boolean; status: string }[] | null;
};
export const ratio = (a: number | null, b: number | null) => (a == null || !b ? null : a / b);
const sum = (l: (number | null)[]) => l.reduce<number>((t, v) => t + (v ?? 0), 0);
const cents = (v: number) => Math.round(v * 100) / 100;
const monthsBetween = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000 / 30.4375;

export type Kpi = { key: string; label: string; value: number | null; format: "int" | "brl" | "pct" | "months"; formula: string; parts: [string, number | null, Kpi["format"]][]; records: { id: string; name: string; detail?: number | string | null; format?: Kpi["format"] }[]; money?: boolean; lowerIsBetter?: boolean };

export function computeKpis(f: Facts, from: string, to: string): Kpi[] {
  const c = f.clients;
  const inP = (d: string | null) => d != null && d >= from && d <= to;
  const rec = (l: ClientFact[], fn?: (x: ClientFact) => number | string | null, format?: Kpi["format"]) => l.map((x) => ({ id: x.id, name: x.name, detail: fn?.(x), format }));
  const by = (s: string) => c.filter((x) => x.status === s);
  const paying = c.filter((x) => (x.mrr_end ?? 0) > 0).sort((a, b) => b.mrr_end! - a.mrr_end!);
  const mrr = f.money ? cents(sum(c.map((x) => x.mrr_end))) : null;
  const base = c.filter((x) => x.start && x.start < from && (!x.end || x.end >= from));
  const lost = base.filter((x) => inP(x.end));
  const mrrStart = f.money ? cents(sum(c.map((x) => x.mrr_start))) : null;
  const drop = (x: ClientFact) => Math.max(0, (x.mrr_start ?? 0) - (x.mrr_end ?? 0));
  const shrunk = c.filter((x) => drop(x) > 0);
  const lostMrr = f.money ? cents(sum(c.map(drop))) : null;
  const inPortfolio = c.filter((x) => ["ativo", "onboarding"].includes(x.status));
  const withMedia = inPortfolio.filter((x) => x.media != null);
  const media = withMedia.length ? cents(sum(withMedia.map((x) => x.media))) : null;
  const tenured = c.filter((x) => x.start && x.start <= f.today);
  const tenure = (x: ClientFact) => Math.max(0, monthsBetween(x.start!, x.end && x.end < f.today ? x.end : f.today));
  const committed = f.forecast ? cents(sum(f.forecast.map((x) => x.committed))) : null;
  const renewal = f.forecast ? cents(sum(f.forecast.map((x) => x.renewal))) : null;
  const isNew = c.filter((x) => inP(x.start)), gone = c.filter((x) => ["cancelado", "inativo"].includes(x.status) && inP(x.end));
  const start = (x: ClientFact) => x.start, end = (x: ClientFact) => x.end;
  return [
    { key: "mrr", label: "MRR", money: true, value: mrr, format: "brl", formula: "Soma das mensalidades vigentes no fim do período, normalizadas por mês. Não inclui implementação, variável, % sobre mídia nem verba do cliente.", parts: [["Clientes com receita recorrente", paying.length, "int"]], records: rec(paying, (x) => x.mrr_end, "brl") },
    { key: "arr", label: "ARR", money: true, value: mrr == null ? null : cents(mrr * 12), format: "brl", formula: "MRR × 12", parts: [["MRR", mrr, "brl"]], records: rec(paying, (x) => cents(x.mrr_end! * 12), "brl") },
    { key: "ticket", label: "Ticket médio mensal", money: true, value: ratio(mrr, paying.length), format: "brl", formula: "MRR ÷ clientes com receita recorrente", parts: [["MRR", mrr, "brl"], ["Clientes recorrentes", paying.length, "int"]], records: rec(paying, (x) => x.mrr_end, "brl") },
    { key: "committed", label: "Receita contratada (12 meses)", money: true, value: committed, format: "brl", formula: "Soma do MRR já contratado para cada um dos próximos 12 meses, até o fim de cada contrato. Renovação automática é mostrada à parte porque é premissa, não garantia.", parts: [["Contratada", committed, "brl"], ["Se todas as renovações automáticas ocorrerem, soma-se", renewal, "brl"]], records: rec(paying, (x) => x.mrr_end, "brl") },
    { key: "active", label: "Clientes ativos", value: by("ativo").length, format: "int", formula: "Clientes com status Ativo hoje", parts: [], records: rec(by("ativo"), start) },
    { key: "onboarding", label: "Em onboarding", value: by("onboarding").length, format: "int", formula: "Clientes com status Onboarding hoje", parts: [], records: rec(by("onboarding"), start) },
    { key: "new", label: "Novos clientes", value: isNew.length, format: "int", formula: "Clientes cujo relacionamento começou no período", parts: [], records: rec(isNew, start) },
    { key: "cancelled", label: "Clientes perdidos", lowerIsBetter: true, value: gone.length, format: "int", formula: "Clientes cancelados ou inativados no período", parts: [], records: rec(gone, end) },
    { key: "inactive", label: "Pausados e inativos", value: by("inativo").length + by("pausado").length, format: "int", formula: "Clientes com status Pausado ou Inativo hoje", parts: [["Pausados", by("pausado").length, "int"], ["Inativos", by("inativo").length, "int"]], records: rec([...by("pausado"), ...by("inativo")], start) },
    { key: "churn", label: "Churn de clientes", lowerIsBetter: true, value: ratio(lost.length, base.length), format: "pct", formula: "Clientes da base inicial perdidos no período ÷ base inicial", parts: [["Perdidos da base inicial", lost.length, "int"], ["Base no início do período", base.length, "int"]], records: rec(lost, end) },
    { key: "revchurn", label: "Churn bruto de receita", money: true, lowerIsBetter: true, value: ratio(lostMrr, mrrStart), format: "pct", formula: "MRR perdido por cancelamentos e reduções ÷ MRR inicial, somado por cliente", parts: [["MRR perdido", lostMrr, "brl"], ["MRR inicial", mrrStart, "brl"]], records: rec(shrunk, drop, "brl") },
    { key: "concentration", label: "Concentração de receita", money: true, lowerIsBetter: true, value: ratio(paying[0]?.mrr_end ?? null, mrr), format: "pct", formula: "MRR do maior cliente ÷ MRR total", parts: [["Maior cliente", paying[0]?.mrr_end ?? null, "brl"], ["Três maiores somam", ratio(sum(paying.slice(0, 3).map((x) => x.mrr_end)), mrr), "pct"]], records: rec(paying, (x) => ratio(x.mrr_end, mrr), "pct") },
    { key: "media", label: "Mídia sob gestão", value: media, format: "brl", formula: "Soma da verba mensal dos clientes ativos e em onboarding. É dinheiro do cliente: não entra na receita.", parts: [["Clientes com verba informada", withMedia.length, "int"], ["Clientes sem essa informação", inPortfolio.length - withMedia.length, "int"]], records: rec(withMedia, (x) => x.media, "brl") },
    { key: "avgmedia", label: "Mídia média por cliente", value: ratio(media, withMedia.length), format: "brl", formula: "Mídia sob gestão ÷ clientes com verba informada", parts: [["Mídia sob gestão", media, "brl"], ["Clientes com verba informada", withMedia.length, "int"]], records: rec(withMedia, (x) => x.media, "brl") },
    { key: "tenure", label: "Permanência média", value: tenured.length ? sum(tenured.map(tenure)) / tenured.length : null, format: "months", formula: "Média de meses entre início e fim (ou hoje) do relacionamento", parts: [["Clientes considerados", tenured.length, "int"]], records: rec(tenured, tenure, "months") },
    { key: "expiring", label: "Contratos a vencer", money: true, lowerIsBetter: true, value: f.expiring ? f.expiring.length : null, format: "int", formula: "Contratos ativos dentro do maior prazo de alerta configurado, mais os já vencidos sem renovação", parts: [["Já vencidos", f.expiring?.filter((x) => x.status === "vencido").length ?? null, "int"]], records: (f.expiring ?? []).map((x) => ({ id: x.client_id, name: `${x.client} (${x.number})`, detail: x.end })) },
  ];
}

export function byNiche(f: Facts) {
  const m = new Map<string, number>();
  for (const c of f.clients) if (["ativo", "onboarding"].includes(c.status)) m.set(c.niche || "Não informado", (m.get(c.niche || "Não informado") ?? 0) + 1);
  return [...m].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
}
/** Distribui a verba por plataforma; o que não foi detalhado aparece como "Não detalhado". */
export function byPlatform(f: Facts, labels: Record<string, string>) {
  const m = new Map<string, number>();
  for (const c of f.clients) {
    if (!["ativo", "onboarding"].includes(c.status)) continue;
    const parts = Object.entries(c.platforms ?? {});
    for (const [k, v] of parts) m.set(labels[k] ?? k, (m.get(labels[k] ?? k) ?? 0) + Number(v));
    const rest = (c.media ?? 0) - sum(parts.map(([, v]) => Number(v)));
    if (rest > 0.005) m.set("Não detalhado", (m.get("Não detalhado") ?? 0) + rest);
  }
  return [...m].map(([name, value]) => ({ name, value: cents(value) })).filter((x) => x.value > 0).sort((a, b) => b.value - a.value);
}
