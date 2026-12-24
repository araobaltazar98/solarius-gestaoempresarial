export type Perf = { investment: number; impressions: number | null; reach: number | null; clicks: number | null; leads: number | null; qualified_leads: number | null; appointments: number | null; attendances: number | null; sales: number | null; revenue: number | null; rows?: Partial<Perf>[] };
const BASE = ["investment", "impressions", "reach", "clicks", "leads", "qualified_leads", "appointments", "attendances", "sales", "revenue"] as const;
export const total = (rows: Partial<Perf>[]): Perf => ({ ...sums(rows), rows });
const sums = (rows: Partial<Perf>[]): Perf => Object.fromEntries(BASE.map((k) => { const l = rows.map((r) => r[k]).filter((v) => v != null) as number[]; return [k, l.length ? Math.round(l.reduce((a, b) => a + Number(b), 0) * 100) / 100 : k === "investment" ? 0 : null]; })) as unknown as Perf;
const div = (a: number | null, b: number | null) => (a == null || !b ? null : a / b);
/** Métricas de entrega: só entram na conta as linhas que têm os dois números. Senão, uma fonte sem impressões inflaria o CTR. */
const paired = (p: Perf, a: "investment" | "impressions" | "clicks", b: "impressions" | "reach" | "clicks") => { const s = p.rows ? sums(p.rows.filter((r) => r[a] != null && r[b] != null)) : p; return div(s[a], s[b]); };
export type Metric = { key: string; label: string; format: "brl" | "int" | "pct" | "pct2" | "x"; calc: (p: Perf) => number | null; formula: string; down?: boolean };
/** Indicadores de mídia. Denominador ausente ou zero → null, nunca zero. Alcance e frequência não são somáveis entre dias, por isso são aproximados. */
export const METRICS: Metric[] = [
  { key: "investment", label: "Investimento", format: "brl", calc: (p) => p.investment, formula: "Soma do investimento" },
  { key: "impressions", label: "Impressões", format: "int", calc: (p) => p.impressions, formula: "Soma das impressões" },
  { key: "reach", label: "Alcance somado", format: "int", calc: (p) => p.reach, formula: "Soma do alcance diário. A mesma pessoa pode contar em mais de um dia." },
  { key: "frequency", label: "Frequência aprox.", format: "x", calc: (p) => paired(p, "impressions", "reach"), formula: "Impressões ÷ alcance somado" },
  { key: "cpm", label: "CPM", format: "brl", calc: (p) => { const v = paired(p, "investment", "impressions"); return v == null ? null : v * 1000; }, formula: "Investimento ÷ impressões × 1.000", down: true },
  { key: "clicks", label: "Cliques", format: "int", calc: (p) => p.clicks, formula: "Soma dos cliques" },
  { key: "ctr", label: "CTR", format: "pct2", calc: (p) => paired(p, "clicks", "impressions"), formula: "Cliques ÷ impressões" },
  { key: "cpc", label: "CPC", format: "brl", calc: (p) => paired(p, "investment", "clicks"), formula: "Investimento ÷ cliques", down: true },
  { key: "leads", label: "Leads", format: "int", calc: (p) => p.leads, formula: "Soma dos leads" },
  { key: "cpl", label: "CPL", format: "brl", calc: (p) => div(p.investment, p.leads), formula: "Investimento ÷ leads", down: true },
  { key: "conversion", label: "Taxa de conversão", format: "pct", calc: (p) => div(p.leads, p.clicks), formula: "Leads ÷ cliques" },
  { key: "qualified_leads", label: "Leads qualificados", format: "int", calc: (p) => p.qualified_leads, formula: "Soma dos leads qualificados" },
  { key: "cpql", label: "CPQL", format: "brl", calc: (p) => div(p.investment, p.qualified_leads), formula: "Investimento ÷ leads qualificados", down: true },
  { key: "appointments", label: "Agendamentos", format: "int", calc: (p) => p.appointments, formula: "Soma dos agendamentos" },
  { key: "cpa", label: "Custo por agendamento", format: "brl", calc: (p) => div(p.investment, p.appointments), formula: "Investimento ÷ agendamentos", down: true },
  { key: "appointment_rate", label: "Taxa de agendamento", format: "pct", calc: (p) => div(p.appointments, p.leads), formula: "Agendamentos ÷ leads" },
  { key: "attendances", label: "Comparecimentos", format: "int", calc: (p) => p.attendances, formula: "Soma dos comparecimentos" },
  { key: "attendance_rate", label: "Taxa de comparecimento", format: "pct", calc: (p) => div(p.attendances, p.appointments), formula: "Comparecimentos ÷ agendamentos" },
  { key: "sales", label: "Vendas", format: "int", calc: (p) => p.sales, formula: "Soma das vendas" },
  { key: "close_rate", label: "Taxa de fechamento", format: "pct", calc: (p) => div(p.sales, p.attendances ?? p.appointments), formula: "Vendas ÷ comparecimentos (ou agendamentos, se não houver comparecimentos)" },
  { key: "cac", label: "CAC", format: "brl", calc: (p) => div(p.investment, p.sales), formula: "Investimento em mídia ÷ vendas", down: true },
  { key: "revenue", label: "Receita atribuída", format: "brl", calc: (p) => p.revenue, formula: "Soma da receita atribuída às campanhas" },
  { key: "roas", label: "ROAS", format: "x", calc: (p) => div(p.revenue, p.investment), formula: "Receita atribuída ÷ investimento" },
];
export const DEFAULT_METRICS = ["investment", "impressions", "ctr", "cpc", "leads", "cpl", "qualified_leads", "appointments", "cpa", "sales", "cac", "revenue", "roas"];
/** % da meta. Em indicadores de custo, gastar menos que a meta é melhor. */
export function attainment(m: Metric, value: number | null, target?: number | null) {
  if (value == null || !target) return null;
  const v = m.key === "ctr" ? value * 100 : value;
  return m.down ? (v ? target / v : null) : v / target;
}
/** Um total da conta (campanha vazia) somado a campanhas detalhadas no mesmo dia conta duas vezes. */
export function duplicates(rows: { client_id: string; day: string; platform: string; campaign: string }[]) {
  const m = new Map<string, Set<boolean>>(); for (const r of rows) { const k = `${r.client_id}|${r.day}|${r.platform}`; (m.get(k) ?? m.set(k, new Set()).get(k)!).add(r.campaign === ""); }
  return [...m].filter(([, s]) => s.size > 1).map(([k]) => { const [client_id, day, platform] = k.split("|"); return { client_id, day, platform }; });
}
