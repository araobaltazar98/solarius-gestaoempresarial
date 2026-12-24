import "server-only";
import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes } from "node:crypto";
const key = () => Buffer.from(hkdfSync("sha256", process.env.BETTER_AUTH_SECRET!, "solarius", "integrations", 32));
/** AES-256-GCM. A chave deriva do segredo da instalação, que nunca sai do servidor. */
export function seal(v: string) { const iv = randomBytes(12); const c = createCipheriv("aes-256-gcm", key(), iv); const d = Buffer.concat([c.update(v, "utf8"), c.final()]); return Buffer.concat([iv, c.getAuthTag(), d]).toString("base64"); }
export function open(v: string) { const b = Buffer.from(v, "base64"); const d = createDecipheriv("aes-256-gcm", key(), b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8"); }
export const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");
export const sign = (secret: string, body: string) => createHmac("sha256", secret).update(body).digest("hex");
export const token = (prefix: string) => prefix + randomBytes(24).toString("base64url");
