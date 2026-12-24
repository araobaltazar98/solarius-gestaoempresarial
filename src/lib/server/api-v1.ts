import "server-only";
import { NextResponse } from "next/server";
import { sha256 } from "./crypto";
import { withSystem } from "./db";
import { HttpError, toResponse } from "./http";
const hits = new Map<string, { n: number; at: number }>();
/** API para n8n e outras ferramentas: Authorization: Bearer sol_… (120 chamadas por minuto por chave). */
export const v1 = (scope: string, fn: (c: { org: string; req: Request; json: () => Promise<any> }) => Promise<unknown>) => async (req: Request) => {
  try {
    const t = /^Bearer (sol_[\w-]{20,})$/.exec(req.headers.get("authorization") ?? "")?.[1]; if (!t) throw new HttpError(401, "Envie a chave em Authorization: Bearer.");
    const h = sha256(t); const [k] = await withSystem((q) => q("update api_tokens set last_used_at = now() where token_hash = $1 and revoked_at is null returning organization_id, scopes, app.org_blocked(organization_id) blocked", [h]));
    if (!k) throw new HttpError(401, "Chave inválida ou revogada."); if (!k.scopes.includes(scope)) throw new HttpError(403, `Esta chave não tem a permissão ${scope}.`); if (k.blocked && scope.endsWith("write")) throw new HttpError(403, "Assinatura inativa: empresa em modo somente leitura.");
    const w = hits.get(h), now = Date.now(); if (!w || now - w.at > 60_000) hits.set(h, { n: 1, at: now }); else if (++w.n > 120) throw new HttpError(429, "Limite de 120 chamadas por minuto.");
    if (Number(req.headers.get("content-length") ?? 0) > 2_000_000) throw new HttpError(413, "Envie no máximo 2 MB por chamada.");
    return NextResponse.json(await fn({ org: k.organization_id, req, json: async () => { try { return await req.json(); } catch { throw new HttpError(400, "JSON inválido."); } } }));
  } catch (e) { return toResponse(e); }
};
