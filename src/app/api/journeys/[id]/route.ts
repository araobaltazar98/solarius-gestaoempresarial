import { z } from "zod";
import { dataSchema } from "@/lib/journey";
import { createDocument, signAsOwner } from "@/lib/server/autentique";
import { contractPdf, DEFAULT_TEMPLATE, fillContract } from "@/lib/server/contract";
import { dropFile, loadFile, saveFile } from "@/lib/server/files";
import { HttpError, isUuid, route } from "@/lib/server/http";
import { autentique, JOURNEY, markSigned, syncSignature } from "@/lib/server/journey";
export const dynamic = "force-dynamic"; export const maxDuration = 60;
const terms = z.object({ start: z.iso.date("Informe o início."), months: z.number().int().min(0).max(60), due_day: z.number("Informe o dia do vencimento.").int().min(1, "Dia inválido.").max(31, "Dia inválido."), payment: z.enum(["pix", "boleto", "cartao", "transferencia", "outro"]) }); const text = z.string().trim().min(100, "O contrato está muito curto.").max(60_000);
const body = z.discriminatedUnion("action", [z.object({ action: z.literal("draft"), terms }), z.object({ action: z.literal("preview"), text }), z.object({ action: z.literal("send"), terms, text: text.optional(), document_id: z.uuid().optional(), mode: z.enum(["autentique", "manual"]), link: z.string().trim().max(500).optional(), sign_me: z.boolean().default(false) }), z.object({ action: z.literal("signed") }), z.object({ action: z.literal("cancel") }), z.object({ action: z.literal("sync") })]);
export const POST = route(async ({ db, org, params, json, userId }) => {
  const v = body.parse(await json()); if (!isUuid(params.id)) throw new HttpError(404, "Jornada não encontrada.");
  const j = await db(async (q) => { if (!(await q("select app.has_perm($1,'contracts.write') and app.has_perm($1,'pipeline.write') ok", [org]))[0].ok) throw new HttpError(403, "Você não tem permissão para esta ação."); return (await q(`${JOURNEY} where j.id = $1 and j.organization_id = $2`, [params.id, org]))[0]; }); if (!j?.client_id) throw new HttpError(404, "Converta em cliente antes de gerar o contrato.");
  if (v.action === "preview") return new Response(new Uint8Array(await contractPdf(v.text, `Contrato ${j.company}`)), { headers: { "content-type": "application/pdf" } });
  if (v.action === "sync") { await syncSignature(j.id); return; }
  if (v.action === "signed") { if (j.contract_status === "assinado") return; if (j.contract_status !== "enviado") throw new HttpError(409, "Envie o contrato antes de marcar como assinado."); await db((q) => markSigned(q, j.id)); return; }
  if (v.action === "cancel") { if (j.contract_status === "assinado") throw new HttpError(409, "O contrato já foi assinado."); await db((q) => q("update journeys set contract_status = 'nenhum', sign_external_id = null, sign_link = null, sent_at = null where id = $1", [j.id])); return; }
  const data = dataSchema.safeParse(j.contract_data); if (!data.success) throw new HttpError(409, "O cliente ainda não preencheu os dados."); if (j.contract_status === "assinado") throw new HttpError(409, "O contrato já foi assinado.");
  if (v.action === "draft") { const p = j.settings.provider; if (!p?.name || !p?.tax_id || !p?.address || !p?.city) throw new HttpError(422, "Preencha seus dados em Configurações → Contrato antes de gerar."); return { text: fillContract(j.settings.contract_template || DEFAULT_TEMPLATE, data.data, p, v.terms, j.items ?? []) }; }
  if (j.contract_status === "enviado") throw new HttpError(409, "Já existe um contrato aguardando assinatura. Cancele o envio para mandar outro.");
  if (v.mode === "manual" && v.link && !/^https:\/\/\S+$/.test(v.link)) throw new HttpError(422, "O link de assinatura precisa começar com https://."); if (!v.text && !v.document_id) throw new HttpError(422, "Gere o contrato ou envie um PDF.");
  if (/\{\{\s*\w+\s*\}\}/.test(v.text ?? "")) throw new HttpError(422, "Ainda há um campo entre chaves {{ }} no texto. Troque pelo valor.");
  let pdf: Buffer, doc = v.document_id ?? null, path = "";
  if (doc) { const [d] = await db((q) => q("select storage_path, mime_type from documents where id = $1 and organization_id = $2", [doc, org])); if (d?.mime_type !== "application/pdf") throw new HttpError(422, "Envie o contrato em PDF."); pdf = await loadFile(d.storage_path); }
  else { pdf = await contractPdf(v.text!, `Contrato ${j.company}`); const f = await saveFile(org, new File([new Uint8Array(pdf)], "contrato.pdf")); path = f.path; doc = await db(async (q) => (await q("insert into documents(organization_id, client_id, contract_id, name, category, mime_type, size_bytes, storage_path, created_by) values($1,$2,$3,$4,'contrato',$5,$6,$7,$8) returning id", [org, j.client_id, j.contract_id, `Contrato ${j.company}.pdf`.slice(0, 255), f.mime, f.size, f.path, userId]))[0].id).catch(async (e) => { await dropFile(f.path); throw e; }); }
  let ext: { id: string; link: string | null } | null = null; const mail = data.data.email.toLowerCase(); let signed = false, warn = "";
  if (v.mode === "autentique") {
    const a = await autentique(org); if (!a) throw new HttpError(409, "Conecte a Autentique em Integrações.");
    try { ext = await createDocument(a.token, { name: `Contrato ${j.company}`, pdf, client: mail, owner: a.email, message: `Olá, ${data.data.nome.split(" ")[0]}! Este é o contrato do nosso trabalho. É só conferir e assinar.`, sandbox: a.sandbox }); }
    catch (e) { if (path) { await db((q) => q("delete from documents where id = $1", [doc])).catch(() => {}); await dropFile(path); } throw e; }
    if (v.sign_me && a.email && a.email !== mail) await signAsOwner(a.token, ext.id).then(() => { signed = true; }, (e) => { warn = `Contrato enviado, mas a sua assinatura não foi registrada: ${(e as Error).message}`; });
  }
  await db(async (q) => {
    let k = j.contract_id; const t = v.terms; const val = [org, j.client_id, t.start, t.months || null, t.due_day, t.payment, j.monthly_total ?? 0, j.one_time_total || null];
    if (!k) k = (await q("insert into contracts(organization_id, client_id, number, status, start_date, loyalty_months, due_day, payment_method, recurring_amount, setup_fee) values($1,$2,'','aguardando_assinatura',$3,$4,$5,$6,$7,$8) returning id", val))[0].id;
    else await q("update contracts set status = 'aguardando_assinatura', start_date = $3, loyalty_months = $4, due_day = $5, payment_method = $6, end_date = case when $4::int is null then end_date else ($3::date + make_interval(months => $4::int) - interval '1 day')::date end where id = $7 and organization_id = $1 and client_id = $2 and status <> 'ativo'", [...val.slice(0, 6), k]);
    await q("update journeys set contract_id = $2, contract_document_id = $3, contract_text = $4, contract_status = 'enviado', sign_provider = $5, sign_external_id = $6, sign_email = $7, sign_link = $8, sent_at = now(), sign_checked_at = null, owner_signed_at = $9 where id = $1", [j.id, k, doc, v.text ?? null, v.mode, ext?.id ?? null, mail, ext ? ext.link : v.link || null, signed ? new Date() : null]);
  });
  return { warn };
});
