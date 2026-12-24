import { checkLink, loadFile } from "@/lib/server/files";
import { HttpError, isUuid, route } from "@/lib/server/http";
export const dynamic = "force-dynamic";
const disposition = (n: string) => `attachment; filename="${n.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w .()-]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(n).replace(/['()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase())}`;
/** Entrega o arquivo. Exige sessão + assinatura válida + permissão atual (RLS). */
export const GET = route(async ({ req, db, userId, params }) => {
  const u = new URL(req.url).searchParams;
  if (!isUuid(params.id) || !checkLink(params.id, userId, Number(u.get("exp")), u.get("sig") ?? "")) throw new HttpError(403, "Link expirado ou inválido. Baixe novamente pelo sistema.");
  const [d] = await db((q) => q("select name, mime_type, storage_path from documents where id = $1", [params.id]));
  if (!d) throw new HttpError(404, "Documento não encontrado.");
  return new Response(new Uint8Array(await loadFile(d.storage_path)), { headers: { "Content-Type": d.mime_type, "Content-Disposition": disposition(d.name), "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" } });
}, { org: false });
