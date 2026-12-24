// Prepara papéis do banco e aplica as migrations pendentes, em ordem, cada uma em transação.
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export async function migrate(adminUrl, passwords) {
  let client;
  for (let i = 0; ; i++) {
    client = new pg.Client({ connectionString: adminUrl });
    try { await client.connect(); break; }
    catch (e) { await client.end().catch(() => {}); if (i >= 60) throw e; await new Promise((r) => setTimeout(r, 1000)); }
  }
  try {
    await client.query("select pg_advisory_lock(727272)");
    for (const r of ["authenticated"]) {
      await client.query(`do $$ begin if not exists (select from pg_roles where rolname='${r}') then create role ${r} nologin; end if; end $$`);
    }
    for (const [role, pass] of Object.entries(passwords)) {
      const lit = client.escapeLiteral(pass);
      const { rowCount } = await client.query("select 1 from pg_roles where rolname=$1", [role]);
      await client.query(`${rowCount ? "alter" : "create"} role ${role} login noinherit nosuperuser nobypassrls password ${lit}`);
    }
    await client.query("grant authenticated to solarius_app");
    await client.query("alter role solarius_auth set search_path = auth");
    await client.query("create table if not exists public._migrations(name text primary key, applied_at timestamptz not null default now())");
    const dir = path.join(root, "db/migrations");
    for (const f of (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort()) {
      if ((await client.query("select 1 from public._migrations where name=$1", [f])).rowCount) continue;
      await client.query("begin");
      try {
        await client.query(await readFile(path.join(dir, f), "utf8"));
        await client.query("insert into public._migrations(name) values($1)", [f]);
        await client.query("commit");
        console.log("migration aplicada:", f);
      } catch (e) { await client.query("rollback"); throw new Error(`${f}: ${e.message} (pos ${e.position ?? "-"}) ${e.where ?? ""}`); }
    }
  } finally { await client.end(); }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await migrate(process.env.DATABASE_ADMIN_URL, {
    solarius_app: process.env.APP_DB_PASSWORD,
    solarius_auth: process.env.AUTH_DB_PASSWORD,
  });
}
