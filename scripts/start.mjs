// Partida em produção: carrega segredos, aplica migrations e sobe o servidor.
import pg from "pg";
import { migrate } from "./migrate.mjs";
import { loadSecrets } from "./secrets.mjs";
const s = loadSecrets(process.env.SECRETS_DIR ?? "/secrets");
const host = process.env.DB_HOST ?? "solarius-db", port = process.env.DB_PORT ?? 5432, db = process.env.DB_NAME ?? "solarius";
const admin = `postgres://postgres:${s.db_password}@${host}:${port}/${db}`;
await migrate(admin, { solarius_app: s.app_db_password, solarius_auth: s.auth_db_password });
const c = new pg.Client({ connectionString: admin }); await c.connect();
if (!(await c.query('select 1 from auth."user" limit 1')).rowCount) console.log(`\n>>> Primeiro acesso: abra ${process.env.APP_URL}/setup e use o código de instalação ${s.setup_code}\n`);
await c.end();
Object.assign(process.env, {
  DATABASE_URL: `postgres://solarius_app:${s.app_db_password}@${host}:${port}/${db}`,
  AUTH_DATABASE_URL: `postgres://solarius_auth:${s.auth_db_password}@${host}:${port}/${db}`,
  BETTER_AUTH_SECRET: s.auth_secret, SETUP_CODE: s.setup_code,
});
await import("../server.js");
