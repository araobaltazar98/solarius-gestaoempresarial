import "server-only";
import pg from "pg";

pg.types.setTypeParser(1700, Number); // numeric → number (valores até 14 dígitos cabem com exatidão em centavos)
pg.types.setTypeParser(20, Number);
pg.types.setTypeParser(1082, (v) => v); // date fica como AAAA-MM-DD, sem fuso

const g = globalThis as unknown as { _app?: pg.Pool; _auth?: pg.Pool };
const pool = (url: string | undefined, max: number) => {
  const p = new pg.Pool({ connectionString: url, max, idleTimeoutMillis: 30_000, statement_timeout: 20_000 });
  p.on("error", (e) => console.error("pg pool:", e.message));
  return p;
};
export const appPool = () => (g._app ??= pool(process.env.DATABASE_URL, 10));
export const authPool = () => (g._auth ??= pool(process.env.AUTH_DATABASE_URL, 5));

export type Q = <T = any>(sql: string, params?: unknown[]) => Promise<T[]>;

/** Transação com a identidade do usuário: o papel "authenticated" está sempre sujeito a RLS. */
export const withUser = <T>(userId: string, fn: (q: Q) => Promise<T>) => tx("authenticated", userId, fn);
/** Rotinas internas (agenda, webhooks, API). Ignora RLS: toda consulta precisa filtrar organization_id. */
export const withSystem = <T>(fn: (q: Q) => Promise<T>) => tx("solarius_system", null, fn);
async function tx<T>(role: "authenticated" | "solarius_system", userId: string | null, fn: (q: Q) => Promise<T>): Promise<T> {
  const c = await appPool().connect();
  try {
    await c.query("begin");
    await c.query("select set_config('request.jwt.claims',$1,true)", [userId ? JSON.stringify({ sub: userId }) : ""]);
    await c.query(`set local role ${role}`);
    const out = await fn(async (sql, params) => (await c.query(sql, params as any[])).rows);
    await c.query("commit");
    return out;
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
