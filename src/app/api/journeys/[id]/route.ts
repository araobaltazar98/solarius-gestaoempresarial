import { z } from "zod";
import { savedDataSchema } from "@/lib/journey";
import { contractPdf } from "@/lib/server/contract";
import { HttpError, isUuid, route } from "@/lib/server/http";
import { JOURNEY, markSigned, syncSignature } from "@/lib/server/journey";
import { contractText, sendContract } from "@/lib/server/send-contract";
export const dynamic = "force-dynamic"; export const maxDuration = 60;
const terms = z.object({ start: z.iso.date("Informe o início."), months: z.number().int().min(0).max(60), due_day: z.number("Informe o dia do vencimento.").int().min(1, "Dia inválido.").max(31, "Dia inválido."), payment: z.enum(["pix", "boleto", "cartao", "transferencia", "outro"]) }); const text = z.string().trim().min(100, "O contrato está muito curto.").max(60_000);
const body = z.discriminatedUnion("action", [z.object({ action: z.literal("draft"), terms }), z.object({ action: z.literal("preview"), text }), z.object({ action: z.literal("send"), terms, text: text.optional(), document_id: z.uuid().optional(), mode: z.enum(["autentique", "manual", "signed"]), link: z.string().trim().max(500).optional(), sign_me: z.boolean().default(false) }), z.object({ action: z.literal("signed") }), z.object({ action: z.literal("cancel") }), z.object({ action: z.literal("sync") })]);
export const POST = route(async ({ db, org, params, json, userId }) => {
  const v = body.parse(await json()); if (!isUuid(params.id)) throw new HttpError(404, "Jornada não encontrada.");
  const j = await db(async (q) => { if (!(await q("select app.has_perm($1,'contracts.write') and app.has_perm($1,'pipeline.write') ok", [org]))[0].ok) throw new HttpError(403, "Você não tem permissão para esta ação."); return (await q(`${JOURNEY} where j.id = $1 and j.organization_id = $2`, [params.id, org]))[0]; }); if (!j?.client_id) throw new HttpError(404, "Converta em cliente antes de gerar o contrato.");
  if (v.action === "preview") return new Response(new Uint8Array(await contractPdf(v.text, `Contrato ${j.company}`)), { headers: { "content-type": "application/pdf" } });
  if (v.action === "sync") { await syncSignature(j.id); return; }
  if (v.action === "signed") { if (j.contract_status === "assinado") return; if (j.contract_status !== "enviado") throw new HttpError(409, "Envie o contrato antes de marcar como assinado."); await db((q) => markSigned(q, j.id)); return; }
  if (v.action === "cancel") { if (j.contract_status === "assinado") throw new HttpError(409, "O contrato já foi assinado."); await db((q) => q("update journeys set contract_status = 'nenhum', sign_external_id = null, sign_link = null, sent_at = null where id = $1", [j.id])); return; }
  if (!savedDataSchema.safeParse(j.contract_data).success) throw new HttpError(409, "O cliente ainda não preencheu os dados."); if (j.contract_status === "assinado") throw new HttpError(409, "O contrato já foi assinado.");
  if (v.action === "draft") return { text: contractText(j, v.terms) };
  if (j.contract_status === "enviado") throw new HttpError(409, "Já existe um contrato aguardando assinatura. Cancele o envio para mandar outro.");
  const r = await sendContract(db, org, j, v, userId); if (v.mode === "signed") await db((q) => markSigned(q, j.id)); return r;
});
