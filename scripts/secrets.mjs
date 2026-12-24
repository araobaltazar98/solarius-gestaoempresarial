// Gera, uma única vez, os segredos da instalação no volume /secrets. Nunca sobrescreve os existentes.
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const names = { db_password: 32, app_db_password: 32, auth_db_password: 32, auth_secret: 48 };
export function loadSecrets(dir) {
  mkdirSync(dir, { recursive: true });
  const read = (n, make) => { const f = `${dir}/${n}`; if (!existsSync(f)) writeFileSync(f, make(), { mode: 0o444, flag: "wx" }); return readFileSync(f, "utf8").trim(); };
  const out = Object.fromEntries(Object.entries(names).map(([n, size]) => [n, read(n, () => randomBytes(size).toString("hex"))]));
  out.setup_code = read("setup_code", () => randomBytes(5).toString("hex").toUpperCase());
  return out;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) { loadSecrets(process.env.SECRETS_DIR ?? "/secrets"); console.log("segredos prontos"); }
