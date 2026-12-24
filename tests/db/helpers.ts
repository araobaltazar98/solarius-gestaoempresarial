import { randomUUID } from "node:crypto";
import pg from "pg";
import { migrate } from "../../scripts/migrate.mjs";

const base = process.env.TEST_DATABASE_URL ?? "postgres://postgres@localhost:5433/postgres";
export type Row = Record<string, any>;

/** Banco descartável com as migrations reais aplicadas; consultas usam o mesmo papel restrito da aplicação. */
export async function testDb() {
  const name = "t_" + randomUUID().replaceAll("-", "").slice(0, 12);
  const root = new pg.Client({ connectionString: base });
  await root.connect();
  await root.query(`create database ${name}`);
  const url = new URL(base);
  url.pathname = "/" + name;
  const log = console.log; console.log = () => {};
  await migrate(url.toString(), { solarius_app: "app", solarius_auth: "auth" });
  console.log = log;
  const admin = new pg.Pool({ connectionString: url.toString(), max: 2 });
  const appUrl = new URL(url); appUrl.username = "solarius_app"; appUrl.password = "app";
  const pool = new pg.Pool({ connectionString: appUrl.toString(), max: 4 });

  for (const p of [admin, pool]) p.on("error", () => {});
  const user = async (label: string) => {
    const { rows } = await admin.query(`insert into auth."user"(name,email,"emailVerified") values($1,$2,true) returning id`, [label, `${randomUUID()}@teste.com`]);
    return rows[0].id as string;
  };
  /** Executa como um usuário, com RLS ativo. */
  const as = async (uid: string | null, sql: string, params: unknown[] = []): Promise<Row[]> => {
    const c = await pool.connect();
    try {
      await c.query("begin");
      await c.query("select set_config('request.jwt.claims',$1,true)", [uid ? JSON.stringify({ sub: uid }) : ""]);
      await c.query("set local role authenticated");
      const r = await c.query(sql, params);
      await c.query("commit");
      return r.rows;
    } catch (e) { await c.query("rollback"); throw e; } finally { c.release(); }
  };
  const roleId = async (org: string, key: string) => (await admin.query("select id from roles where organization_id=$1 and key=$2", [org, key])).rows[0].id as string;
  const org = async (uid: string, label = "Empresa") => (await as(uid, "select create_organization($1) id", [label]))[0].id as string;
  const member = async (owner: string, orgId: string, key: string) => {
    const u = await user(key);
    await as(owner, "insert into organization_members(organization_id,user_id,role_id) values($1,$2,$3)", [orgId, u, await roleId(orgId, key)]);
    return u;
  };
  const client = async (uid: string, orgId: string, extra: Row = {}) => insert(uid, "clients", { organization_id: orgId, trade_name: "Cliente " + randomUUID().slice(0, 5), status: "ativo", relationship_start: "2025-01-10", ...extra });
  const insert = async (uid: string, table: string, v: Row) => {
    const k = Object.keys(v);
    return (await as(uid, `insert into ${table}(${k.join(",")}) values(${k.map((_, i) => "$" + (i + 1)).join(",")}) returning *`, Object.values(v)))[0];
  };
  const mrr = async (uid: string, orgId: string, d: string) => Number((await as(uid, "select coalesce(sum(amount),0) v from contract_mrr_at($1,$2)", [orgId, d]))[0].v);
  const close = async () => { await pool.end(); await admin.end(); await new Promise((r) => setTimeout(r, 100)); await root.query(`drop database ${name} with (force)`); await root.end(); };
  return { admin, as, user, org, member, client, insert, mrr, roleId, close };
}
