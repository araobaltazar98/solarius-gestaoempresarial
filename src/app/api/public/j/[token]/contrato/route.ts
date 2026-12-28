import { withSystem } from "@/lib/server/db";
import { loadFile } from "@/lib/server/files";
import { HttpError, toResponse } from "@/lib/server/http";
import { byToken } from "@/lib/server/journey";
export const dynamic = "force-dynamic";
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await params; const d = await withSystem(async (q) => { const j = await byToken(q, token); if (!["enviado", "assinado"].includes(j.contract_status)) return null; return (await q("select storage_path from documents where id = $1 and organization_id = $2", [j.contract_document_id, j.organization_id]))[0]; });
    if (!d) throw new HttpError(404, "O contrato ainda não está disponível.");
    return new Response(new Uint8Array(await loadFile(d.storage_path)), { headers: { "content-type": "application/pdf", "content-disposition": 'inline; filename="contrato.pdf"', "Cache-Control": "private, no-store" } });
  } catch (e) { return toResponse(e); }
}
