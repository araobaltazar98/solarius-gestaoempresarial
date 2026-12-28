import "server-only";
import { savedDataSchema } from "../journey";
import { today } from "../utils";
import { createDocument, signAsOwner } from "./autentique";
import { contractPdf, DEFAULT_TEMPLATE, fillContract, type Terms } from "./contract";
import { withSystem, type Q } from "./db";
import { dropFile, loadFile, saveFile } from "./files";
import { HttpError } from "./http";
import { autentique, JOURNEY, tell } from "./journey";

type Run = <T>(fn: (q: Q) => Promise<T>) => Promise<T>;
export type Send = { terms: Terms; text?: string; document_id?: string; mode: "autentique" | "manual" | "signed"; link?: string; sign_me: boolean };
export const contractText = (j: any, terms: Terms) => {
  const p = j.settings.provider; if (!p?.name || !p?.tax_id || !p?.address || !p?.city) throw new HttpError(422, "Preencha seus dados em Configurações → Contrato antes de gerar.");
  return fillContract(j.settings.contract_template || DEFAULT_TEMPLATE, savedDataSchema.parse(j.contract_data), p, terms, j.items ?? []);
};
/** Gera ou carrega o PDF, manda para assinatura e libera no link do cliente. */
export async function sendContract(db: Run, org: string, j: any, v: Send, userId: string | null) {
  const data = savedDataSchema.safeParse(j.contract_data); if (!data.success) throw new HttpError(409, "O cliente ainda não preencheu os dados.");
  if (v.mode === "manual" && !/^https:\/\/\S+$/.test(v.link ?? "")) throw new HttpError(422, "Cole o link de assinatura, começando com https://."); if (!v.text && !v.document_id) throw new HttpError(422, "Gere o contrato ou envie um PDF.");
  if (/\{\{\s*\w+\s*\}\}/.test(v.text ?? "")) throw new HttpError(422, "Ainda há um campo entre chaves {{ }} no texto. Troque pelo valor.");
  const [lock] = await db((q) => q("update journeys set sending_at = now() where id = $1 and contract_status in ('nenhum','recusado') and (sending_at is null or sending_at < now() - interval '2 minutes') returning id", [j.id])); if (!lock) throw new HttpError(409, "Este contrato já foi enviado ou está sendo enviado. Atualize a página.");
  try {
    let pdf: Buffer, doc = v.document_id ?? null, path = "";
    if (doc) { const [d] = await db((q) => q("select storage_path, mime_type from documents where id = $1 and organization_id = $2", [doc, org])); if (d?.mime_type !== "application/pdf") throw new HttpError(422, "Envie o contrato em PDF."); pdf = await loadFile(d.storage_path); }
    else { pdf = await contractPdf(v.text!, `Contrato ${j.company}`); const f = await saveFile(org, new File([new Uint8Array(pdf)], "contrato.pdf")); path = f.path; doc = await db(async (q) => (await q("insert into documents(organization_id, client_id, contract_id, name, category, mime_type, size_bytes, storage_path, created_by) values($1,$2,$3,$4,'contrato',$5,$6,$7,$8) returning id", [org, j.client_id, j.contract_id, `Contrato ${j.company}.pdf`.slice(0, 255), f.mime, f.size, f.path, userId]))[0].id).catch(async (e) => { await dropFile(f.path); throw e; }); }
    let ext: { id: string; link: string | null } | null = null; const mail = data.data.email.toLowerCase(); let signed = false, warn = "";
    if (v.mode === "autentique") {
      try {
        const a = await autentique(org); if (!a) throw new HttpError(409, "Conecte a Autentique em Integrações.");
        ext = await createDocument(a.token, { name: `Contrato ${j.company}`, pdf, client: mail, owner: a.email, message: `Olá, ${data.data.nome.split(" ")[0]}! Este é o contrato do nosso trabalho. É só conferir e assinar.`, sandbox: a.sandbox });
        if (v.sign_me && a.email && a.email !== mail) await signAsOwner(a.token, ext.id).then(() => { signed = true; }, (e) => { warn = `Contrato enviado, mas a sua assinatura não foi registrada: ${(e as Error).message}`; });
      } catch (e) { if (path) { await db((q) => q("delete from documents where id = $1", [doc])).catch(() => {}); await dropFile(path); } throw e; }
    }
    await db(async (q) => {
      let k = j.contract_id; const t = v.terms; const val = [org, j.client_id, t.start, t.months || null, t.due_day, t.payment, j.monthly_total ?? 0, j.one_time_total || null];
      if (!k) k = (await q("insert into contracts(organization_id, client_id, number, status, start_date, loyalty_months, due_day, payment_method, recurring_amount, setup_fee) values($1,$2,'','aguardando_assinatura',$3,$4,$5,$6,$7,$8) returning id", val))[0].id;
      else await q("update contracts set status = 'aguardando_assinatura', start_date = $3, loyalty_months = $4, due_day = $5, payment_method = $6, end_date = case when $4::int is null then end_date else ($3::date + make_interval(months => $4::int) - interval '1 day')::date end where id = $7 and organization_id = $1 and client_id = $2 and status <> 'ativo'", [...val.slice(0, 6), k]);
      await q("update journeys set contract_id = $2, contract_document_id = $3, contract_text = $4, contract_status = 'enviado', sign_provider = $5, sign_external_id = $6, sign_email = $7, sign_link = $8, sent_at = now(), sign_checked_at = null, owner_signed_at = $9 where id = $1", [j.id, k, doc, v.text ?? null, ext ? "autentique" : "manual", ext?.id ?? null, mail, ext ? ext.link : v.mode === "manual" ? v.link : null, signed ? new Date() : null]);
    });
    return { warn };
  } finally { await db((q) => q("update journeys set sending_at = null where id = $1", [j.id])).catch(() => {}); }
}
/** Com a opção ligada na Autentique, o contrato sai assim que o cliente preenche os dados. Se algo faltar, o gestor é avisado. */
export async function autoContract(id: string) {
  const [j] = await withSystem((q) => q(`${JOURNEY} where j.id = $1`, [id])); if (!j) return; const a = await autentique(j.organization_id); if (!a?.auto || j.is_demo) return;
  try {
    const d = savedDataSchema.parse(j.contract_data); if (!j.items?.length) throw new HttpError(422, "A proposta não tem valores.");
    const terms = { start: today(), months: a.months, due_day: d.vencimento ?? 10, payment: d.pagamento ?? "pix" };
    const r = await sendContract(withSystem as Run, j.organization_id, j, { terms, text: contractText(j, terms), mode: "autentique", sign_me: a.sign_me }, null);
    await tell(j, "jornada.contrato_enviado", `Contrato de ${j.company} enviado para assinatura`, r.warn || "O cliente já pode assinar pelo link dele.");
  } catch (e) { console.error("contrato automático:", (e as Error).message); await tell(j, "jornada.contrato_pendente", `O contrato de ${j.company} não saiu sozinho`, `${e instanceof HttpError ? e.message : "Houve um erro ao gerar."} Gere e envie pela tela do cliente.`); }
}
