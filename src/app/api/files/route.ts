import { z } from "zod";
import { DOC_CATEGORY } from "@/lib/domain";
import { dropFile, MAX_BYTES, saveFile } from "@/lib/server/files";
import { HttpError, route } from "@/lib/server/http";
export const dynamic = "force-dynamic";
const id = z.preprocess((v) => v || null, z.uuid().nullable());
const meta = z.object({ client_id: id, contract_id: id, meeting_id: id, task_id: id, work_task_id: id, transaction_id: id, category: z.enum(["logo", ...DOC_CATEGORY.map((c) => c.value)]) });

export const POST = route(async ({ req, db, org, userId }) => {
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BYTES + 100_000) throw new HttpError(413, "O arquivo passa de 25 MB.");
  const form = await req.formData().catch(() => { throw new HttpError(400, "Envio inválido."); });
  const file = form.get("file");
  if (!(file instanceof File)) throw new HttpError(422, "Selecione um arquivo.");
  const m = meta.parse(Object.fromEntries(["client_id", "contract_id", "meeting_id", "task_id", "work_task_id", "transaction_id", "category"].map((k) => [k, form.get(k)])));
  const need = m.category === "logo" ? "clients.write" : "documents.write";
  await db(async (q) => { if (!(await q("select app.has_perm($1,$2) ok", [org, need]))[0].ok) throw new HttpError(403, "Você não tem permissão para esta ação."); });
  const f = await saveFile(org, file);
  if (m.category === "logo" && (!f.mime.startsWith("image/") || !m.client_id)) { await dropFile(f.path); throw new HttpError(422, "O logo precisa ser uma imagem."); }
  try {
    return await db(async (q) => {
      // Herdar o cliente do contrato mantém o documento na página certa.
      if (m.contract_id) m.client_id = (await q("select client_id from contracts where id = $1 and organization_id = $2", [m.contract_id, org]))[0]?.client_id ?? m.client_id;
      const [d] = await q("insert into documents(organization_id, client_id, contract_id, meeting_id, task_id, name, category, mime_type, size_bytes, storage_path, created_by, work_task_id, transaction_id) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) returning id",
        [org, m.client_id, m.contract_id, m.meeting_id, m.task_id, file.name.slice(-255), m.category, f.mime, f.size, f.path, userId, m.work_task_id, m.transaction_id]);
      if (m.category === "logo") await q("update clients set logo_document_id = $1 where id = $2 and organization_id = $3", [d.id, m.client_id, org]);
      return d;
    });
  } catch (e) { await dropFile(f.path); throw e; }
});
