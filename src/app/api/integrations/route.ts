import { z } from "zod";
import { PROVIDERS } from "@/lib/server/ai";
import { seal } from "@/lib/server/crypto";
import { HttpError, route } from "@/lib/server/http";
import { testMeta } from "@/lib/server/meta";
export const dynamic = "force-dynamic"; export const maxDuration = 120;
const body = z.object({ provider: z.enum(["openai", "anthropic", "meta_ads"]), secret: z.string().trim().min(10, "Cole a chave completa.").max(2000).optional(), config: z.object({ model: z.string().max(100).optional(), default: z.boolean().optional(), lead_action: z.string().max(100).optional() }).default({}), test: z.boolean().optional() });
/** Só marca como conectado depois que o provedor aceita a chave. A chave é cifrada e nunca volta para a tela. */
export const POST = route(async ({ db, org, json }) => {
  const v = body.parse(await json());
  await db(async (q) => { if (!(await q("select app.has_perm($1,'integrations.manage') ok", [org]))[0].ok) throw new HttpError(403, "Você não tem permissão para esta ação."); });
  let info: any = null;
  if (v.secret) info = v.provider === "meta_ads" ? await testMeta(v.secret) : { models: await PROVIDERS[v.provider].models(v.secret) };
  if (v.test) return info ?? { ok: true };
  if (v.provider !== "meta_ads" && !v.config.model) throw new HttpError(422, "Escolha o modelo.");
  await db(async (q) => {
    if (v.config.default) await q("update integrations set config = config || '{\"default\":false}' where organization_id = $1 and provider in ('openai','anthropic')", [org]);
    // Sem "on conflict": ele exigiria ler secret_enc, coluna que nenhum usuário pode ler
    if (v.secret) { const p = [org, v.provider, seal(v.secret), v.config]; if (!(await q("update integrations set secret_enc = $3, config = $4, status = 'conectado', last_error = null, last_checked_at = now() where organization_id = $1 and provider = $2 returning id", p)).length) await q("insert into integrations(organization_id, provider, secret_enc, config, status, last_checked_at) values($1,$2,$3,$4,'conectado',now())", p); }
    else if (!(await q("update integrations set config = config || $3::jsonb where organization_id = $1 and provider = $2 returning id", [org, v.provider, JSON.stringify(v.config)])).length) throw new HttpError(422, "Cole a chave para conectar.");
  });
  return info ?? { ok: true };
});
