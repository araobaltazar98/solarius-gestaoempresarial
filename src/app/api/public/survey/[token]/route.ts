import { z } from "zod";
import { withSystem } from "@/lib/server/db";
import { assertOrigin, HttpError, toResponse } from "@/lib/server/http";
export const dynamic = "force-dynamic";
const body = z.object({ score: z.number("Escolha uma nota.").int().min(0).max(10), comment: z.string().trim().max(2000).nullish(), respondent: z.string().trim().max(160).nullish() });
/** Resposta pública da pesquisa: o token de uso único é a única credencial. */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  try {
    assertOrigin(req); const { token } = await params; const v = body.parse(await req.json());
    const r = await withSystem((q) => q("update satisfaction_surveys set score = $2, comment = $3, respondent = coalesce($4, respondent), status = 'respondida', answered_at = now() where token = $1 and status = 'enviada' and expires_at > now() returning id", [token, v.score, v.comment || null, v.respondent || null]));
    if (!r.length) throw new HttpError(410, "Esta pesquisa já foi respondida ou expirou."); return Response.json({ ok: true });
  } catch (e) { return toResponse(e); }
}
