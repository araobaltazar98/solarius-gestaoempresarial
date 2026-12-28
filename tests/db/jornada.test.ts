import { afterAll, beforeAll, expect, it } from "vitest";
import { testDb } from "./helpers";
let t: Awaited<ReturnType<typeof testDb>>, a: string, b: string, orgA: string, orgB: string;
beforeAll(async () => { t = await testDb(); a = await t.user("a"); b = await t.user("b"); orgA = await t.org(a, "Empresa A"); orgB = await t.org(b, "Empresa B"); }, 60000); afterAll(() => t.close());
const mk = async (u: string, org: string, name: string) => (await t.as(u, "select journey_create($1,$2,$3,'Ana','11999990000','ana@x.com') id", [org, "tok-" + name.replace(/\W/g, "") + "-1234567890", name]))[0].id;
it("isola a jornada entre empresas", async () => {
  const id = await mk(a, orgA, "Alfa"); expect(await t.as(b, "select * from journeys")).toHaveLength(0); await expect(mk(b, orgA, "Invasao")).rejects.toThrow(); await expect(t.as(b, "select journey_convert($1,$2)", [orgA, id])).rejects.toThrow(); await expect(t.as(b, "select journey_decline($1,$2,'Achou caro',null)", [orgA, id])).rejects.toThrow(); expect(orgB).toBeTruthy();
});
it("recusa guarda motivo e reabre; conversão leva respostas, valor e contrato", async () => {
  const id = await mk(a, orgA, "Beta"); await t.as(a, "select journey_decline($1,$2,'Achou caro','muito')", [orgA, id]); expect((await t.as(a, "select o.lost_reason from journeys j join opportunities o on o.id = j.opportunity_id where j.id = $1", [id]))[0].lost_reason).toBe("Achou caro"); await t.as(a, "select journey_reopen($1,$2)", [orgA, id]);
  const [j] = await t.as(a, "select opportunity_id from journeys where id = $1", [id]); const p = await t.insert(a, "proposals", { organization_id: orgA, opportunity_id: j.opportunity_id, title: "Proposta", items: JSON.stringify([{ name: "Gestão", qty: 1, price: 2500, monthly: true }]) }); await t.as(a, "update journeys set proposal_id = $2, briefing = $3 where id = $1", [id, p.id, JSON.stringify({ ticket: 800, site: "x.com.br" })]);
  const [{ c }] = await t.as(a, "select journey_convert($1,$2) c", [orgA, id]); expect((await t.as(a, "select avg_ticket, website, status from clients where id = $1", [c]))[0]).toMatchObject({ avg_ticket: "800.00", website: "x.com.br", status: "onboarding" }); expect(Number((await t.as(a, "select k.recurring_amount v from journeys j join contracts k on k.id = j.contract_id where j.id = $1", [id]))[0].v)).toBe(2500); expect(await t.mrr(a, orgA, new Date().toISOString().slice(0, 10))).toBe(0);
  await expect(t.as(a, "select journey_decline($1,$2,'Achou caro',null)", [orgA, id])).rejects.toThrow(/antes da conversão/);
});
it("cliente antigo com contrato ativo ganha link direto nos resultados", async () => {
  const c = await t.client(a, orgA); await t.insert(a, "contracts", { organization_id: orgA, client_id: c.id, number: "", status: "ativo", start_date: "2026-01-01", recurring_amount: 1000 }); const [{ id }] = await t.as(a, "select journey_for_client($1,$2,'tok-antigo-1234567890') id", [orgA, c.id]); expect((await t.as(a, "select contract_status, live_at is not null live from journeys where id = $1", [id]))[0]).toEqual({ contract_status: "assinado", live: true }); expect((await t.as(a, "select journey_for_client($1,$2,'outro-token-1234567890') id", [orgA, c.id]))[0].id).toBe(id);
});
