import { describe, expect, it } from "vitest";
import { byPlatform, computeKpis, ratio, type ClientFact, type Facts } from "@/lib/metrics";
import { parseNumber, schemas, validTaxId } from "@/lib/domain";

const cl = (v: Partial<ClientFact>): ClientFact => ({ id: Math.random() + "", name: "x", niche: null, status: "ativo", owner_id: null, start: "2025-01-01", end: null, media: null, platforms: {}, mrr_start: 0, mrr_end: 0, ...v });
const facts = (clients: ClientFact[], v: Partial<Facts> = {}): Facts => ({ money: true, today: "2026-06-30", clients, history: [], forecast: [], expiring: [], ...v });
const get = (f: Facts, k: string) => computeKpis(f, "2026-06-01", "2026-06-30").find((x) => x.key === k)!.value;

describe("indicadores", () => {
  it("sem base não divide por zero: devolve null", () => {
    const f = facts([]);
    for (const k of ["ticket", "churn", "revchurn", "concentration", "media", "avgmedia", "tenure"]) expect(get(f, k), k).toBeNull();
    expect(ratio(1, 0)).toBeNull(); expect(ratio(0, 5)).toBe(0);
  });
  it("MRR, ARR, ticket e concentração", () => {
    const f = facts([cl({ mrr_end: 3000 }), cl({ mrr_end: 1000 }), cl({ mrr_end: 0 })]);
    expect([get(f, "mrr"), get(f, "arr"), get(f, "ticket"), get(f, "concentration")]).toEqual([4000, 48000, 2000, 0.75]);
  });
  it("churn de clientes considera só a base inicial", () => {
    const f = facts([cl({}), cl({}), cl({}), cl({ status: "cancelado", end: "2026-06-10" }), cl({ status: "cancelado", start: "2026-06-02", end: "2026-06-20" }), cl({ status: "cancelado", end: "2026-05-10" })]);
    expect(get(f, "churn")).toBe(0.25); expect(get(f, "cancelled")).toBe(2);
  });
  it("churn de receita soma cancelamentos e reduções, sem compensar com expansão", () => {
    const f = facts([cl({ mrr_start: 1000, mrr_end: 0 }), cl({ mrr_start: 2000, mrr_end: 1500 }), cl({ mrr_start: 2000, mrr_end: 9000 })]);
    expect(get(f, "revchurn")).toBe(0.3);
  });
  it("sem permissão financeira nada de valor aparece", () => {
    const f = facts([cl({ mrr_start: null, mrr_end: null })], { money: false, forecast: null, expiring: null });
    for (const k of ["mrr", "arr", "ticket", "revchurn", "concentration", "committed", "expiring"]) expect(get(f, k), k).toBeNull();
  });
  it("verba de mídia não altera a receita e mostra o que falta detalhar", () => {
    const f = facts([cl({ media: 1000, platforms: { meta: 600 }, mrr_end: 100 })]);
    expect(get(f, "mrr")).toBe(100); expect(get(f, "media")).toBe(1000);
    expect(byPlatform(f, { meta: "Meta" })).toEqual([{ name: "Meta", value: 600 }, { name: "Não detalhado", value: 400 }]);
  });
});
describe("validação", () => {
  it("números em formato brasileiro", () => {
    expect([parseNumber("R$ 1.234,56"), parseNumber("1234.5"), parseNumber("12,5%"), parseNumber("")]).toEqual([1234.56, 1234.5, 12.5, null]);
  });
  it("CNPJ e CPF", () => {
    expect(validTaxId("11222333000181")).toBe(true); expect(validTaxId("52998224725")).toBe(true); expect(validTaxId("12ABC34501DE35")).toBe(true);
    expect(validTaxId("11222333000180")).toBe(false); expect(validTaxId("11111111111")).toBe(false);
  });
  it("edição parcial não injeta campos ausentes e bloqueia javascript: em links", () => {
    expect(schemas.clients.partial().parse({ city: "Santos" })).toEqual({ city: "Santos" });
    expect(schemas.meetings.partial().safeParse({ meeting_url: "javascript:alert(1)" }).success).toBe(false);
  });
});
