import { z } from "zod";
import { HttpError, route } from "@/lib/server/http";
export const dynamic = "force-dynamic";
const body = z.object({ role_id: z.uuid(), permission: z.string().max(60), enabled: z.boolean() });
export const POST = route(async ({ db, org, json }) => {
  const v = body.parse(await json());
  await db(async (q) => {
    const [r] = await q("select key from roles where id = $1 and organization_id = $2", [v.role_id, org]);
    if (!r || ["proprietario", "cliente_externo"].includes(r.key)) throw new HttpError(422, "Esta função não pode ser alterada.");
    if (v.enabled) await q("insert into role_permissions(organization_id, role_id, permission) values($1,$2,$3) on conflict do nothing", [org, v.role_id, v.permission]);
    else if (!(await q("delete from role_permissions where organization_id = $1 and role_id = $2 and permission = $3 returning 1", [org, v.role_id, v.permission])).length) throw new HttpError(403, "Somente o proprietário altera permissões.");
  });
});
