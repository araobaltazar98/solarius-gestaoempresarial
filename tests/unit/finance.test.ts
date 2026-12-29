import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { parseDuration } from "@/lib/domain";
import { actualMargin, buildDre, ltv, plannedMargin, profitability, summarize } from "@/lib/finance";
import { attainment, duplicates, METRICS, total } from "@/lib/perf";

describe("DRE", () => {
  it("fecha as contas e usa a receita líquida nos percentuais", () => {
    const row = (dre_group: string, amount: number, month = "2026-01") => ({ month, dre_group, category: dre_group, amount });
    const d = buildDre([row("receita_recorrente", 10000), row("receita_avulsa", 2000, "2026-02"), row("impostos", 1200), row("terceiros", 1800), row("folha", 4000), row("nao_operacional", -100)], ["2026-01", "2026-02"]);
    const v = Object.fromEntries(d.map((l) => [l.key, l.total])); expect(v).toMatchObject({ gross: 12000, net: 10800, contribution: 9000, operating: 5000, final: 4900, folha: -4000 });
    expect(d.find((l) => l.key === "contribution")!.pct).toBeCloseTo(9000 / 10800); expect(d.find((l) => l.key === "gross")!.months).toEqual({ "2026-01": 10000, "2026-02": 2000 });
  });
  it("sem receita, margens são nulas", () => { expect(summarize({ folha: 100 }).operatingPct).toBeNull(); });
});
describe("rentabilidade", () => {
  const c = (id: string, revenue: number, minutes: number, labor: number, x = {}) => ({ id, name: id, status: "ativo", groups: { receita_recorrente: revenue }, minutes, labor, uncosted: 0, plan_hours: null, out_of_scope: 0, ...x });
  it("não conta a mão de obra duas vezes e o rateio fecha com o total", () => {
    const p = profitability({ method: "receita", shared: { folha: 3000, ferramentas: 500, impostos: 600 }, clients: [c("a", 6000, 600, 1000), c("b", 4000, 300, 500)] }, 1);
    expect(p.pool).toBe(2000); const sum = p.rows.reduce((t, r) => t + r.result, 0); expect(sum).toBeCloseTo(10000 - 600 - 3000 - 500); expect(p.rows.find((r) => r.id === "a")!.indirect).toBe(1200);
  });
  it("sinaliza prejuízo, excesso de horas e desvio de escopo; muda o critério se faltar base", () => {
    const p = profitability({ method: "horas", shared: { despesa_fixa: 1000 }, clients: [c("a", 500, 0, 0, { plan_hours: 10, out_of_scope: 2 })] }, 1); expect(p.method).toBe("receita"); expect(p.rows[0].flags).toEqual(["deficitario", "escopo"]);
    expect(profitability({ method: "receita", shared: {}, clients: [c("a", 9000, 720, 0, { plan_hours: 10 })] }, 1).rows[0].flags).toEqual(["horas"]);
  });
  it("LTV exige histórico, perda e margem", () => {
    const h = [{ base: 10, lost: 1 }, { base: 10, lost: 0 }, { base: 10, lost: 0 }]; expect(ltv(3000, 0.5, h).value).toBeCloseTo(3000 * 0.5 * 30); expect(ltv(3000, 0.5, h.slice(1)).value).toBeNull(); expect(ltv(3000, null, h).value).toBeNull();
  });
});
describe("performance", () => {
  const m = (k: string) => METRICS.find((x) => x.key === k)!;
  it("calcula sobre os totais, sem média de médias nem divisão por zero", () => {
    const t = total([{ investment: 100, clicks: 10, impressions: 1000, leads: 1 }, { investment: 300, clicks: 90, impressions: 9000, leads: 3 }]);
    expect([m("cpl").calc(t), m("ctr").calc(t), m("cpm").calc(t), m("roas").calc(t), m("cac").calc(t)]).toEqual([100, 0.01, 40, null, null]); expect(m("cpl").calc(total([{ investment: 50, leads: 0 }]))).toBeNull();
  });
  it("meta de custo é melhor quando o valor é menor; CTR em %", () => { expect(attainment(m("cpl"), 50, 100)).toBe(2); expect(attainment(m("leads"), 50, 100)).toBe(0.5); expect(attainment(m("ctr"), 0.02, 2)).toBe(1); });
  it("aponta total e campanhas no mesmo dia", () => { const b = { client_id: "a", day: "2026-01-01", platform: "meta" }; expect(duplicates([{ ...b, campaign: "" }, { ...b, campaign: "x" }, { ...b, day: "2026-01-02", campaign: "x" }])).toHaveLength(1); });
});
it("duração aceita os formatos usuais", () => { expect(["1:30", "1h30", "1,5", "90min", "2h", "abc", "1:75"].map(parseDuration)).toEqual([90, 90, 90, 90, 120, "abc", "1:75"]); });
it("bloqueia endereços internos nos webhooks e cifra segredos", async () => {
  process.env.BETTER_AUTH_SECRET = "x".repeat(48);
  const { assertPublicUrl, isPrivate } = await import("@/lib/server/net"); const { open, seal } = await import("@/lib/server/crypto");
  for (const u of ["http://a.com", "https://localhost/x", "https://127.0.0.1", "https://10.0.0.1", "https://solarius-db/x", "https://[::1]/", "https://169.254.169.254/", "https://u:p@a.com"]) expect(() => assertPublicUrl(u), u).toThrow();
  expect(assertPublicUrl("https://n8n.exemplo.com.br/webhook/x").hostname).toBe("n8n.exemplo.com.br"); expect(isPrivate("::ffff:10.0.0.1")).toBe(true); expect(isPrivate("8.8.8.8")).toBe(false);
  const s = seal("sk-123"); expect(s).not.toContain("sk-123"); expect(open(s)).toBe("sk-123"); expect(() => open(s.slice(0, -4) + "AAAA")).toThrow();
});
it("CTR ignora linhas sem impressões", () => {
  const ctr = METRICS.find((m) => m.key === "ctr")!; expect(ctr.calc(total([{ investment: 1, clicks: 10, impressions: 100 }, { investment: 1, clicks: 90, impressions: null }]))).toBeCloseTo(0.1);
});

describe("margem", () => {
  it("mês normal: percentuais seguem a receita, e sem receita não há margem", () => {
    expect(plannedMargin(10000, [{ group: "impostos", mode: "pct", value: 6 }, { group: "comissoes", mode: "pct", value: 10 }, { group: "pro_labore", mode: "valor", value: 3000 }, { group: "nao_operacional", mode: "valor", value: 40 }])).toEqual({ revenue: 10000, taxes: 600, variable: 1000, fixed: 3040, profit: 5360, margin: 0.536 });
    expect(plannedMargin(0, [{ group: "ferramentas", mode: "valor", value: 100 }])).toMatchObject({ profit: -100, margin: null });
  });
  it("mês lançado fecha com o resultado final do DRE", () => {
    const g = { receita_recorrente: 5000, receita_avulsa: 1000, impostos: 300, terceiros: 200, folha: 1000, nao_operacional: -50 }; expect(actualMargin(g).profit).toBe(summarize(g).final); expect(actualMargin(g).fixed).toBe(1050);
  });
});
