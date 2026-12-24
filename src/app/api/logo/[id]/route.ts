import { loadFile } from "@/lib/server/files";
import { HttpError, isUuid, route } from "@/lib/server/http";
export const dynamic = "force-dynamic";
export const GET = route(async ({ db, params }) => {
  const [d] = isUuid(params.id) ? await db((q) => q("select mime_type, storage_path from documents where id = $1 and category = 'logo'", [params.id])) : [];
  if (!d) throw new HttpError(404, "Logo não encontrado.");
  return new Response(new Uint8Array(await loadFile(d.storage_path)), { headers: { "Content-Type": d.mime_type, "Cache-Control": "private, max-age=86400" } });
}, { org: false });
