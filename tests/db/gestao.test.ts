import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testDb } from "./helpers";
let db: Awaited<ReturnType<typeof testDb>>; let u: string; let org: string; let c: any;
const cat = async (o: string, g: string, k = "despesa") => (await db.as(u, "select id from financial_categories where organization_id=$1 and dre_group=$2 and kind=$3", [o, g, k]))[0].id;
const one = async (uid: string, sql: string, p: unknown[] = []) => (await db.as(uid, sql, p))[0];
beforeAll(async () => { db = await testDb(); u = await db.user("dono"); org = await db.org(u, "Agência"); c = await db.client(u, org); });
afterAll(() => db.close());

describe("financeiro", () => {
  it("gera o mês sem duplicar, respeita periodicidade e cobra implementação uma vez", async () => {
    await db.insert(u, "contracts", { organization_id: org, client_id: c.id, number: "", status: "ativo", start_date: "2025-01-10", recurring_amount: 1000, setup_fee: 500, due_day: 31 });
    await db.insert(u, "contracts", { organization_id: org, client_id: c.id, number: "", status: "ativo", start_date: "2025-01-10", recurring_amount: 900, billing_interval_months: 3 });
    await db.insert(u, "recurring_transactions", { organization_id: org, kind: "despesa", description: "Ferramenta", category_id: await cat(org, "ferramentas"), amount: 200, starts_on: "2025-01-01" });
    const gen = async (m: string) => (await one(u, "select generate_month($1,$2) n", [org, m])).n;
    expect(await gen("2025-01-01")).toBe(4); expect(await gen("2025-01-15")).toBe(0);
    expect(await gen("2025-02-01")).toBe(2); expect(await gen("2025-04-01")).toBe(3);
    const feb = await one(u, "select due_on::text d, amount from financial_transactions where auto_key like 'contract:%:2025-02'"); expect([feb.d, Number(feb.amount)]).toEqual(["2025-02-28", 1000]);
  });
  it("verba de mídia nunca entra no DRE; caixa e competência ficam separados", async () => {
    const o = await db.org(u, "DRE"); const k = await db.client(u, o);
    const tx = (v: object) => db.insert(u, "financial_transactions", { organization_id: o, client_id: k.id, description: "x teste", competence_on: "2025-03-05", due_on: "2025-04-05", ...v });
    await tx({ kind: "receita", category_id: await cat(o, "receita_recorrente", "receita"), amount: 1000, status: "pago", paid_on: "2025-04-06", paid_amount: 980 });
    await tx({ kind: "receita", category_id: await cat(o, "verba_midia", "receita"), amount: 50000 });
    const sum = async (b: string, a: string, z: string) => Number((await one(u, "select coalesce(sum(amount),0) v from dre_facts($1,$2,$3,$4)", [o, a, z, b])).v);
    expect(await sum("competencia", "2025-03-01", "2025-03-31")).toBe(1000); expect(await sum("caixa", "2025-03-01", "2025-03-31")).toBe(0); expect(await sum("caixa", "2025-04-01", "2025-04-30")).toBe(980);
    await expect(tx({ kind: "despesa", category_id: await cat(o, "receita_recorrente", "receita"), amount: 5 })).rejects.toThrow(/categoria/);
  });
  it("rateio não passa de 100%", async () => {
    const t = await db.insert(u, "financial_transactions", { organization_id: org, kind: "despesa", description: "Compartilhado", category_id: await cat(org, "terceiros"), amount: 100, competence_on: "2025-05-01", due_on: "2025-05-01" });
    const c2 = await db.client(u, org);
    await db.insert(u, "cost_allocations", { organization_id: org, transaction_id: t.id, client_id: c.id, pct: 70 });
    await expect(db.insert(u, "cost_allocations", { organization_id: org, transaction_id: t.id, client_id: c2.id, pct: 40 })).rejects.toThrow(/100%/);
  });
  it("gestor de tráfego não vê financeiro nem custo de hora", async () => {
    const g = await db.member(u, org, "gestor_trafego");
    await db.insert(u, "member_costs", { organization_id: org, user_id: g, hourly_cost: 80 });
    const e = await db.insert(g, "time_entries", { organization_id: org, client_id: c.id, minutes: 90, worked_on: "2025-05-02" });
    for (const t of ["financial_transactions", "member_costs", "time_entry_costs"]) expect(await db.as(g, `select 1 from ${t}`)).toHaveLength(0);
    await expect(db.as(g, "select profitability_facts($1,'2025-05-01','2025-05-31')", [org])).rejects.toThrow(/permissão/);
    const f = (await one(u, "select profitability_facts($1,'2025-05-01','2025-05-31') f", [org])).f; const me = f.clients.find((x: any) => x.id === c.id);
    expect([me.minutes, me.labor, me.groups.terceiros, f.shared.terceiros]).toEqual([90, 120, 70, 30]);
    await db.as(u, "update time_entries set minutes=1 where id=$1", [e.id]); expect((await one(u, "select minutes from time_entries where id=$1", [e.id])).minutes).toBe(90);
  });
});
describe("tarefas", () => {
  it("subtarefa pendente e aprovação bloqueiam; recorrência cria só a próxima", async () => {
    const g = await db.member(u, org, "gestor_trafego");
    const t = await db.insert(u, "tasks", { organization_id: org, title: "Relatório", assignee_id: g, due_on: "2025-06-10", recurrence: "mensal", needs_approval: true });
    const s = await db.insert(u, "tasks", { organization_id: org, title: "Coletar dados", parent_id: t.id });
    const done = (id: string, by = g) => db.as(by, "update tasks set status='concluida' where id=$1", [id]);
    await expect(done(t.id)).rejects.toThrow(/Coletar dados/); await done(s.id); await expect(done(t.id)).rejects.toThrow(/aprovação/);
    await expect(db.as(g, "select approve_task($1,$2)", [org, t.id])).rejects.toThrow(/não pode aprová-la/);
    await db.as(g, "update tasks set approved_at=now() where id=$1", [t.id]); await expect(done(t.id)).rejects.toThrow(/aprovação/);
    await db.as(u, "select approve_task($1,$2)", [org, t.id]); await done(t.id);
    const next = await db.as(u, "select due_on::text d from tasks where title='Relatório' and status='a_fazer'"); expect(next.map((x) => x.d)).toEqual(["2025-07-10"]);
    expect((await db.as(g, "select 1 from notifications where title='Tarefa aprovada'")).length).toBe(1);
  });
});
describe("pipeline", () => {
  it("perda exige motivo; conversão não duplica cliente", async () => {
    const st = async (k: string) => (await one(u, "select id from pipeline_stages where organization_id=$1 and kind=$2 order by position limit 1", [org, k])).id;
    const o = await db.insert(u, "opportunities", { organization_id: org, company: "Nova Clínica", decision_maker: "Ana Souza", stage_id: await st("aberto"), monthly_value: 2500 });
    await expect(db.as(u, "update opportunities set stage_id=$1 where id=$2", [await st("perdido"), o.id])).rejects.toThrow(/motivo/);
    const a = (await one(u, "select convert_opportunity($1,$2) id", [org, o.id])).id, b = (await one(u, "select convert_opportunity($1,$2) id", [org, o.id])).id; expect(a).toBe(b);
    const o2 = await db.insert(u, "opportunities", { organization_id: org, company: "nova clínica ", stage_id: await st("aberto") });
    expect((await one(u, "select convert_opportunity($1,$2) id", [org, o2.id])).id).toBe(a);
    expect((await db.as(u, "select 1 from clients where lower(trade_name)='nova clínica'")).length).toBe(1); expect(Number((await one(u, "select recurring_amount v from contracts where client_id=$1", [a])).v)).toBe(2500);
  });
});
describe("Health Score e alertas", () => {
  it("ausência não vira zero; cobertura baixa dá insuficiente; pesos são redistribuídos", async () => {
    const o = await db.org(u, "CS"); const k = await db.client(u, o); const get = async () => { await db.as(u, "select refresh_health($1)", [o]); return one(u, "select score, coverage from health_scores where client_id=$1", [k.id]); };
    expect(await get()).toEqual({ score: null, coverage: 0 });
    await db.insert(u, "satisfaction_surveys", { organization_id: o, client_id: k.id, score: 9, answered_at: new Date().toISOString() }); expect(await get()).toEqual({ score: null, coverage: 20 });
    await db.insert(u, "health_assessments", { organization_id: o, client_id: k.id, criterion: "performance", score: 60 }); expect(await get()).toEqual({ score: 72, coverage: 50 });
  });
  it("alerta abre, não duplica e se resolve sozinho; respeita permissão", async () => {
    const o = await db.org(u, "Alertas"); const k = await db.client(u, o); const g = await db.member(u, o, "gestor_trafego");
    const t = await db.insert(u, "financial_transactions", { organization_id: o, client_id: k.id, kind: "receita", description: "Mensalidade", category_id: await cat(o, "receita_recorrente", "receita"), amount: 100, competence_on: "2025-01-01", due_on: "2025-01-01" });
    const go = () => db.as(u, "select refresh_alerts($1)", [o]); await go(); await go();
    expect((await db.as(u, "select severity from alerts where organization_id=$1 and status='aberto'", [o])).map((x) => x.severity)).toEqual(["critico"]);
    expect(await db.as(g, "select 1 from alerts where organization_id=$1", [o])).toHaveLength(0);
    await db.as(u, "update financial_transactions set status='pago' where id=$1", [t.id]); await go(); expect((await one(u, "select status from alerts where organization_id=$1", [o])).status).toBe("resolvido");
  });
});
describe("portal, planos e segredos", () => {
  it("cliente externo só vê o próprio cliente, pela função do portal", async () => {
    const p = await db.member(u, org, "cliente_externo"); const outro = await db.client(u, org, { trade_name: "Outro Sigiloso" });
    await expect(db.as(p, "select portal_data($1)", [org])).rejects.toThrow(/Nenhum cliente/);
    await db.insert(u, "portal_access", { organization_id: org, user_id: p, client_id: c.id });
    const d = (await one(p, "select portal_data($1) d", [org])).d; expect(d.client.id).toBe(c.id); expect(JSON.stringify(d)).not.toContain("Sigiloso");
    await expect(db.as(p, "select portal_data($1,$2)", [org, outro.id])).rejects.toThrow(/Nenhum cliente/);
    for (const t of ["clients", "contracts", "tasks", "financial_transactions", "opportunities", "performance_metrics", "health_scores", "alerts", "role_permissions", "documents"]) expect(await db.as(p, `select 1 from ${t}`), t).toHaveLength(0);
    expect(await db.as(p, "select 1 from organization_members")).toHaveLength(1);
  });
  it("todas as tabelas novas são isoladas entre empresas", async () => {
    const x = await db.user("outro"); await db.org(x, "Concorrente");
    const { rows } = await db.admin.query("select c.relname t from pg_class c join pg_attribute a on a.attrelid=c.oid and a.attname='organization_id' where c.relnamespace='public'::regnamespace and c.relkind in ('r','v')");
    for (const { t } of rows) { let r: any[] = []; try { r = await db.as(x, `select organization_id from ${t} where organization_id=$1`, [org]); } catch (e) { expect((e as Error).message).toMatch(/permission denied/); } expect(r, t).toHaveLength(0); }
    expect((await db.admin.query("select relname from pg_class where relnamespace='public'::regnamespace and relkind='r' and not relrowsecurity and relname<>'_migrations'")).rows).toEqual([]);
  });
  it("limite do plano, teste vencido em somente leitura e administração restrita", async () => {
    const x = await db.user("saas"); const o = await db.org(x, "SaaS"); expect((await one(x, "select plan_key k from subscriptions where organization_id=$1", [o])).k).toBe("teste");
    for (let i = 0; i < 5; i++) await db.client(x, o); await expect(db.client(x, o)).rejects.toThrow(/até 5 clientes/);
    await expect(db.as(x, "select platform_overview()")).rejects.toThrow(/restrito/); await expect(db.as(x, "select platform_set_subscription($1,'{}')", [o])).rejects.toThrow(/restrito/);
    expect((await one(u, "select platform_overview() o")).o.orgs.length).toBeGreaterThan(3);
    await db.admin.query("update subscriptions set trial_ends_on='2025-01-01' where organization_id=$1", [o]);
    expect(await db.as(x, "select 1 from clients where organization_id=$1", [o])).toHaveLength(5); expect(await db.as(x, "update clients set city='x' where organization_id=$1 returning 1", [o])).toHaveLength(0);
  });
  it("segredos cifrados não são legíveis nem aparecem na auditoria", async () => {
    await db.as(u, "insert into integrations(organization_id,provider,secret_enc) values($1,'openai','CIFRADO')", [org]);
    await expect(db.as(u, "select secret_enc from integrations")).rejects.toThrow(/permission denied/); expect(JSON.stringify(await db.as(u, "select * from audit_logs where entity='integrations'"))).not.toContain("CIFRADO");
  });
});
describe("clientes de teste", () => {
  it("MRR esperado: R$ 7.000, com histórico e remoção completa", async () => {
    const o = await db.org(u, "MRR"); await db.as(u, "select create_test_clients($1)", [o]);
    const mrr = async (sql: string) => Number((await one(u, `select coalesce(sum(amount),0) v from contract_mrr_at($1,(${sql})::date)`, [o])).v);
    expect(await mrr("app.today()")).toBe(7000);
    expect(await mrr("date_trunc('month',app.today()) - interval '1 month'")).toBe(8800);
    expect(await mrr("date_trunc('month',app.today()) - interval '2 months' - interval '1 day'")).toBe(8300);
    await db.as(u, "select delete_test_clients($1)", [o]); expect(await mrr("app.today()")).toBe(0);
  });
});

describe("custos em % da receita", () => {
  it("acompanham a receita do mês enquanto abertos, e o pago ou excluído não muda", async () => {
    const o = await db.org(u, "Custos SA"); const k = await db.client(u, o); const id = async (g: string) => (await db.as(u, "select id from financial_categories where organization_id=$1 and dre_group=$2 and kind='despesa'", [o, g]))[0].id;
    await db.insert(u, "contracts", { organization_id: o, client_id: k.id, number: "", status: "ativo", start_date: "2025-01-01", recurring_amount: 1000 });
    const r = await db.insert(u, "recurring_transactions", { organization_id: o, kind: "despesa", description: "Simples", category_id: await id("impostos"), pct: 6, starts_on: "2025-01-15" });
    await expect(db.insert(u, "recurring_transactions", { organization_id: o, kind: "despesa", description: "Dois", category_id: await id("impostos"), pct: 6, amount: 10 })).rejects.toThrow(); await expect(db.insert(u, "recurring_transactions", { organization_id: o, kind: "despesa", description: "Nenhum", category_id: await id("impostos") })).rejects.toThrow();
    const gen = (m: string) => db.as(u, "select generate_month($1,$2)", [o, m]); const tax = async (m: string) => (await db.as(u, "select amount::float a, status, due_on::text d from financial_transactions where recurring_id=$1 and competence_on=$2", [r.id, m]))[0];
    await gen("2025-01-01"); expect(await tax("2025-01-01")).toEqual({ a: 60, status: "aberto", d: "2025-01-15" }); await gen("2025-02-01"); expect((await tax("2025-02-01")).d).toBe("2025-02-10");
    await db.insert(u, "contracts", { organization_id: o, client_id: k.id, number: "", status: "ativo", start_date: "2025-01-01", recurring_amount: 500 }); await db.as(u, "update financial_transactions set status='pago' where recurring_id=$1 and competence_on='2025-02-01'", [r.id]); await gen("2025-01-01"); await gen("2025-01-01"); await gen("2025-02-01"); expect((await tax("2025-01-01")).a).toBe(90); expect((await tax("2025-02-01")).a).toBe(60);
    const [{ f }] = await db.as(u, "select margin_facts($1,'2025-01-01') f", [o]); expect(f).toMatchObject({ mrr: 1500, test: 0, month: { receita_recorrente: 1500, impostos: 90 } });
    const x = await db.user("estranho"); await db.org(x, "Outra"); await expect(db.as(x, "select margin_facts($1,'2025-01-01')", [o])).rejects.toThrow(/permissão/);
  });
});
