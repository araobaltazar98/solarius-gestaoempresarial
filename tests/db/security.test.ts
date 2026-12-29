import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testDb } from "./helpers";

let db: Awaited<ReturnType<typeof testDb>>;
let ownerA: string, ownerB: string, orgA: string, orgB: string, clientA: any;
beforeAll(async () => {
  db = await testDb();
  ownerA = await db.user("donoA"); ownerB = await db.user("donoB");
  orgA = await db.org(ownerA, "Alfa"); orgB = await db.org(ownerB, "Beta");
  clientA = await db.client(ownerA, orgA, { trade_name: "Sigiloso" });
  await db.insert(ownerA, "contracts", { organization_id: orgA, client_id: clientA.id, number: "", status: "ativo", start_date: "2025-02-01", recurring_amount: 1000 });
});
afterAll(() => db.close());

describe("isolamento entre empresas", () => {
  const tables = ["organizations", "roles", "role_permissions", "organization_members", "services", "clients", "client_contacts", "client_business_metrics", "client_assets", "client_events", "contracts", "contract_versions", "contract_services", "onboarding_templates", "onboarding_steps", "onboarding_instances", "onboarding_tasks", "task_comments", "meetings", "meeting_transcripts", "documents", "saved_filters", "audit_logs", "contracts_view", "onboarding_view"];
  it.each(tables)("%s: B não vê nada de A", async (t) => {
    const col = t === "organizations" ? "id" : "organization_id";
    expect(await db.as(ownerB, `select 1 from ${t} where ${col}=$1`, [orgA])).toHaveLength(0);
    expect(await db.as(null, `select 1 from ${t}`)).toHaveLength(0);
  });
  it("toda tabela pública tem RLS ligado", async () => {
    const { rows } = await db.admin.query("select relname from pg_class where relnamespace='public'::regnamespace and relkind='r' and not relrowsecurity and relname<>'_migrations'");
    expect(rows).toEqual([]);
  });
  it("B não grava em A, nem aponta para cliente de A", async () => {
    await expect(db.client(ownerB, orgA)).rejects.toThrow(/row-level security/);
    await expect(db.insert(ownerB, "client_contacts", { organization_id: orgB, client_id: clientA.id, name: "Invasor" })).rejects.toThrow(/foreign key/);
    await db.as(ownerB, "update clients set trade_name='x' where id=$1", [clientA.id]);
    expect((await db.as(ownerA, "select trade_name from clients where id=$1", [clientA.id]))[0].trade_name).toBe("Sigiloso");
  });
  it("não move registro para outra empresa", async () => {
    const both = ownerA; const org2 = await db.org(both, "Alfa 2");
    const c = await db.client(ownerA, orgA);
    await expect(db.as(ownerA, "update clients set organization_id=$1 where id=$2", [org2, c.id])).rejects.toThrow(/entre empresas/);
  });
  it("busca e dashboard não vazam", async () => {
    expect(await db.as(ownerB, "select * from global_search($1,'Sigiloso')", [orgA])).toHaveLength(0);
    await expect(db.as(ownerB, "select dashboard_facts($1,'2025-01-01','2025-12-31')", [orgA])).rejects.toThrow(/Sem permissão/);
    expect(await db.mrr(ownerB, orgA, "2025-06-01")).toBe(0);
  });
  it("tabelas de login são inacessíveis às consultas de negócio", async () => {
    await expect(db.as(ownerA, `select * from auth."user"`)).rejects.toThrow(/permission denied/);
    await expect(db.as(ownerA, `select * from auth.account`)).rejects.toThrow(/permission denied/);
  });
});

describe("permissões por função", () => {
  it("gestor de tráfego edita cliente mas não vê contratos, valores nem eventos de contrato", async () => {
    const u = await db.member(ownerA, orgA, "gestor_trafego");
    await db.as(u, "update clients set city='Santos' where id=$1", [clientA.id]);
    expect(await db.as(u, "select 1 from contracts")).toHaveLength(0);
    expect(await db.as(u, "select 1 from client_events where kind='contrato'")).toHaveLength(0);
    const f = (await db.as(u, "select dashboard_facts($1,'2025-01-01','2025-12-31') f", [orgA]))[0].f;
    expect(f.money).toBe(false);
    expect(JSON.stringify(f)).not.toContain("1000");
    await expect(db.as(u, "update clients set deleted_at=now() where id=$1", [clientA.id])).rejects.toThrow(/arquivar/);
  });
  it("colaborador só consulta clientes", async () => {
    const u = await db.member(ownerA, orgA, "colaborador");
    expect((await db.as(u, "select 1 from clients")).length).toBeGreaterThan(0);
    expect(await db.as(u, "update clients set city='x' returning 1")).toHaveLength(0);
    await expect(db.client(u, orgA)).rejects.toThrow(/row-level security/);
  });
  it("cliente externo não acessa dados", async () => {
    const u = await db.member(ownerA, orgA, "cliente_externo");
    for (const t of ["clients", "contracts", "meetings", "documents", "services"]) expect(await db.as(u, `select 1 from ${t}`)).toHaveLength(0);
  });
  it("membro suspenso perde o acesso", async () => {
    const u = await db.member(ownerA, orgA, "administrador");
    await db.as(ownerA, "update organization_members set status='suspenso' where user_id=$1", [u]);
    expect(await db.as(u, "select 1 from clients")).toHaveLength(0);
  });
  it("administrador não vira proprietário, não remove o dono e não muda permissões", async () => {
    const u = await db.member(ownerA, orgA, "administrador");
    const own = await db.roleId(orgA, "proprietario");
    await expect(db.as(u, "update organization_members set role_id=$1 where user_id=$2", [own, u])).rejects.toThrow(/proprietário/);
    await expect(db.as(u, "delete from organization_members where user_id=$1", [ownerA])).rejects.toThrow(/proprietário/);
    await expect(db.as(u, "insert into role_permissions(organization_id,role_id,permission) values($1,$2,'contracts.read')", [orgA, await db.roleId(orgA, "colaborador")])).rejects.toThrow(/row-level security/);
  });
  it("a empresa nunca fica sem proprietário", async () => {
    await expect(db.as(ownerA, "delete from organization_members where user_id=$1 and organization_id=$2", [ownerA, orgA])).rejects.toThrow(/ao menos um/);
  });
  it("histórico automático e auditoria não podem ser forjados", async () => {
    await expect(db.insert(ownerA, "client_events", { organization_id: orgA, client_id: clientA.id, kind: "contrato", title: "falso" })).rejects.toThrow();
    await expect(db.as(ownerA, "delete from audit_logs")).rejects.toThrow(/permission denied/);
    await expect(db.as(ownerA, "update contract_versions set recurring_amount=1")).rejects.toThrow(/permission denied/);
  });
});

describe("LGPD: exclusão definitiva", () => {
  it("contrato que já valeu só sai pela exclusão do proprietário, na própria empresa", async () => {
    const c = await db.client(ownerA, orgA, { trade_name: "Com Contrato" }); const k = await db.insert(ownerA, "contracts", { organization_id: orgA, client_id: c.id, number: "", status: "ativo", start_date: "2025-02-01", recurring_amount: 10 }); const adm = await db.member(ownerA, orgA, "administrador");
    await expect(db.as(ownerA, "delete from contracts where id=$1", [k.id])).rejects.toThrow(/vigoraram/); await expect(db.as(adm, "select remove_contract($1,$2)", [orgA, k.id])).rejects.toThrow(/proprietário/); await expect(db.as(ownerB, "select remove_contract($1,$2)", [orgA, k.id])).rejects.toThrow(/permissão/); await expect(db.as(ownerB, "select remove_contract($1,$2)", [orgB, k.id])).rejects.toThrow(/permissão/);
    await db.as(ownerA, "select remove_contract($1,$2)", [orgA, k.id]); expect(await db.as(ownerA, "select 1 from contracts where id=$1", [k.id])).toHaveLength(0);
  });
  it("exige arquivar, exige proprietário e limpa a auditoria", async () => {
    const c = await db.client(ownerA, orgA, { trade_name: "Apagar Me" });
    await db.insert(ownerA, "client_contacts", { organization_id: orgA, client_id: c.id, name: "Fulano Pessoal", email: "f@x.com" });
    await db.insert(ownerA, "contracts", { organization_id: orgA, client_id: c.id, number: "", status: "encerrado", start_date: "2025-02-01", terminated_on: "2025-03-01", recurring_amount: 10 });
    await expect(db.as(ownerA, "select purge_client($1,$2)", [orgA, c.id])).rejects.toThrow(/Arquive/);
    const adm = await db.member(ownerA, orgA, "administrador");
    await db.as(ownerA, "update clients set deleted_at=now() where id=$1", [c.id]);
    await expect(db.as(adm, "select purge_client($1,$2)", [orgA, c.id])).rejects.toThrow(/proprietário/);
    await db.as(ownerA, "select purge_client($1,$2)", [orgA, c.id]);
    expect(await db.as(ownerA, "select 1 from clients where id=$1", [c.id])).toHaveLength(0);
    const logs = JSON.stringify(await db.as(ownerA, "select * from audit_logs where organization_id=$1", [orgA]));
    expect(logs).not.toContain("Apagar Me"); expect(logs).not.toContain("Fulano");
  });
});
