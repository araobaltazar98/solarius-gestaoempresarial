import { z } from "zod";
import { dropFile, signLink } from "@/lib/server/files";
import { HttpError, isUuid, route } from "@/lib/server/http";
export const dynamic = "force-dynamic";
export const POST = route(async ({ db, org, userId, params }) => {
  const [d] = isUuid(params.id) ? await db((q) => q("select id from documents where id = $1 and organization_id = $2", [params.id, org])) : [];
  if (!d) throw new HttpError(404, "Documento não encontrado.");
  return { url: signLink(d.id, userId) };
});
export const PATCH = route(async ({ db, org, params, json }) => {
  const v = z.object({ shared_with_client: z.boolean() }).parse(await json());
  if (!isUuid(params.id) || !(await db((q) => q("update documents set shared_with_client = $3 where id = $1 and organization_id = $2 and client_id is not null returning id", [params.id, org, v.shared_with_client]))).length) throw new HttpError(404, "Documento não encontrado ou sem cliente vinculado.");
});
export const DELETE = route(async ({ db, org, params }) => {
  const [d] = isUuid(params.id) ? await db((q) => q("delete from documents where id = $1 and organization_id = $2 returning storage_path", [params.id, org])) : [];
  if (!d) throw new HttpError(403, "Documento não encontrado ou sem permissão.");
  await dropFile(d.storage_path);
});
