import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testDb } from "./helpers";

let db: Awaited<ReturnType<typeof testDb>>;
let u: string;
beforeAll(async () => { db = await testDb(); u = await db.user("dono"); });
afterAll(() => db.close());
const setup = async () => { const org = await db.org(u); const c = await db.client(u, org, { media_budget_monthly: 50000 }); return { org, c }; };
const contract = (org: string, c: any, v: object) => db.insert(u, "contracts", { organization_id: org, client_id: c.id, number: "", status: "ativo", start_date: "2025-01-01", recurring_amount: 1200, ...v });

describe("MRR", () => {
  it("normaliza a periodicidade por mês e ignora verba de mídia, implementação e % sobre mídia", async () => {
    const { org, c } = await setup();
    await contract(org, c, { recurring_amount: 1200, billing_interval_months: 3, setup_fee: 5000, media_fee_pct: 10 });
    await contract(org, c, { recurring_amount: 12000, billing_interval_months: 12 });
    expect(await db.mrr(u, org, "2025-06-01")).toBe(1400);
  });
  it("só conta dentro da vigência; renovação automática estende", async () => {
    const { org, c } = await setup();
    await contract(org, c, { recurring_amount: 100, start_date: "2025-03-10", end_date: "2025-05-31" });
    await contract(org, c, { recurring_amount: 7, start_date: "2025-03-10", end_date: "2025-05-31", auto_renew: true });
    expect(await db.mrr(u, org, "2025-03-09")).toBe(0);
    expect(await db.mrr(u, org, "2025-03-10")).toBe(107);
    expect(await db.mrr(u, org, "2025-05-31")).toBe(107);
    expect(await db.mrr(u, org, "2025-06-01")).toBe(7);
  });
  it("reajuste vale a partir da data efetiva e preserva o passado", async () => {
    const { org, c } = await setup();
    const k = await contract(org, c, { recurring_amount: 1000 });
    await db.as(u, "update contracts set recurring_amount=1500, change_effective_on='2025-07-01', change_kind='reajuste' where id=$1", [k.id]);
    expect(await db.mrr(u, org, "2025-06-30")).toBe(1000);
    expect(await db.mrr(u, org, "2025-07-01")).toBe(1500);
    const v = await db.as(u, "select version_no, kind, recurring_amount from contract_versions where contract_id=$1 order by 1", [k.id]);
    expect(v.map((x) => [x.version_no, x.kind, Number(x.recurring_amount)])).toEqual([[1, "inicial", 1000], [2, "reajuste", 1500]]);
  });
  it("rascunho não conta; ao ativar, conta desde o início; cancelado sai na data", async () => {
    const { org, c } = await setup();
    const k = await contract(org, c, { status: "rascunho", recurring_amount: 800 });
    expect(await db.mrr(u, org, "2025-06-01")).toBe(0);
    await db.as(u, "update contracts set status='ativo' where id=$1", [k.id]);
    expect(await db.mrr(u, org, "2025-01-01")).toBe(800);
    await db.as(u, "update contracts set status='cancelado', terminated_on='2025-08-15' where id=$1", [k.id]);
    expect(await db.mrr(u, org, "2025-08-14")).toBe(800);
    expect(await db.mrr(u, org, "2025-08-15")).toBe(0);
  });
  it("suspenso não conta como receita vigente", async () => {
    const { org, c } = await setup();
    const k = await contract(org, c, {});
    await db.as(u, "update contracts set status='suspenso', change_effective_on='2025-04-01' where id=$1", [k.id]);
    expect(await db.mrr(u, org, "2025-03-31")).toBe(1200);
    expect(await db.mrr(u, org, "2025-04-01")).toBe(0);
  });
});

describe("contratos", () => {
  it("numera em sequência, por empresa", async () => {
    const { org, c } = await setup();
    const a = await contract(org, c, {}); const b = await contract(org, c, {});
    expect([a.number.slice(-3), b.number.slice(-3)]).toEqual(["001", "002"]);
  });
  it("vigente não é apagado; datas incoerentes são recusadas", async () => {
    const { org, c } = await setup();
    const k = await contract(org, c, {});
    await expect(db.as(u, "delete from contracts where id=$1", [k.id])).rejects.toThrow(/não podem ser excluídos/);
    await expect(contract(org, c, { end_date: "2024-01-01" })).rejects.toThrow();
    await expect(contract(org, c, { recurring_amount: -1 })).rejects.toThrow();
  });
  it("situação efetiva usa o prazo de alerta da empresa", async () => {
    const { org, c } = await setup();
    const k = await contract(org, c, {});
    const st = async (days: number) => { await db.as(u, "update contracts set end_date=app.today()+$2::int where id=$1", [k.id, days]); return (await db.as(u, "select effective_status s from contracts_view where id=$1", [k.id]))[0].s; };
    expect(await st(91)).toBe("ativo"); expect(await st(90)).toBe("proximo_vencimento"); expect(await st(-1)).toBe("vencido");
    await db.as(u, `update organizations set settings='{"contract_alert_days":[30]}' where id=$1`, [org]);
    expect(await st(60)).toBe("ativo");
  });
  it("cliente com contrato vigente não pode ser cancelado nem arquivado", async () => {
    const { org, c } = await setup(); await contract(org, c, {});
    await expect(db.as(u, "update clients set status='cancelado' where id=$1", [c.id])).rejects.toThrow(/contrato vigente/);
    await expect(db.as(u, "update clients set deleted_at=now() where id=$1", [c.id])).rejects.toThrow(/contrato vigente/);
  });
});

describe("onboarding", () => {
  it("cria tarefas do modelo, respeita dependências e só conclui sem pendências", async () => {
    const { org } = await setup();
    const c = await db.client(u, org, { status: "onboarding" });
    const tpl = (await db.as(u, "select id from onboarding_templates where organization_id=$1", [org]))[0].id;
    const iid = (await db.as(u, "select start_onboarding($1,$2,$3,'2025-01-01') id", [org, c.id, tpl]))[0].id;
    const tasks = await db.as(u, "select * from onboarding_tasks where instance_id=$1 order by stage_position, position", [iid]);
    expect(tasks).toHaveLength(41);
    const [a, b] = tasks;
    await db.as(u, "update onboarding_tasks set depends_on=array[$1]::uuid[] where id=$2", [a.id, b.id]);
    await expect(db.as(u, "update onboarding_tasks set depends_on=array[$1]::uuid[] where id=$2", [b.id, a.id])).rejects.toThrow(/ciclo/);
    await expect(db.as(u, "update onboarding_tasks set status='concluida' where id=$1", [b.id])).rejects.toThrow(/Conclua antes/);
    await expect(db.as(u, "update onboarding_instances set status='concluido' where id=$1", [iid])).rejects.toThrow(/pendente/);
    await db.as(u, "update onboarding_tasks set status='nao_aplicavel' where id=$1", [a.id]);
    await db.as(u, "update onboarding_tasks set status='concluida' where instance_id=$1 and id<>$2", [iid, a.id]);
    const v = (await db.as(u, "select progress, total, done from onboarding_view where id=$1", [iid]))[0];
    expect([Number(v.progress), v.total, v.done]).toEqual([100, 41, 40]);
    await db.as(u, "update onboarding_instances set status='concluido' where id=$1", [iid]);
    expect((await db.as(u, "select status from clients where id=$1", [c.id]))[0].status).toBe("ativo");
  });
});

describe("demonstração", () => {
  it("fica em empresa separada e pode ser removida por inteiro", async () => {
    const d = (await db.as(u, "select create_demo_organization() id"))[0].id;
    expect((await db.as(u, "select count(*)::int n from clients where organization_id=$1", [d]))[0].n).toBe(11);
    const f = (await db.as(u, "select dashboard_facts($1, app.today()-30, app.today()) f", [d]))[0].f;
    expect(f.history).toHaveLength(12); expect(f.forecast).toHaveLength(12); expect(f.history[11].mrr).toBeGreaterThan(10000);
    await db.as(u, "select delete_demo_organization($1)", [d]);
    expect(await db.as(u, "select 1 from clients where organization_id=$1", [d])).toHaveLength(0);
    const { org } = await setup();
    await expect(db.as(u, "select delete_demo_organization($1)", [org])).rejects.toThrow(/demonstração/);
  });
});
