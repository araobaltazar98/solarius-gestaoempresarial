import { z } from "zod";
import { sha256, token } from "@/lib/server/crypto";
import { route } from "@/lib/server/http";
export const dynamic = "force-dynamic";
const body = z.object({ name: z.string().trim().min(2, "Dê um nome à chave.").max(80), scopes: z.array(z.enum(["performance:write", "leads:write", "clients:read"])).min(1, "Escolha ao menos uma permissão.") });
export const POST = route(async ({ db, org, json }) => {
  const v = body.parse(await json()); const t = token("sol_");
  await db((q) => q("insert into api_tokens(organization_id, name, token_hash, hint, scopes) values($1,$2,$3,$4,$5)", [org, v.name, sha256(t), "…" + t.slice(-4), v.scopes]));
  return { token: t };
});
