import { z } from "zod";
import { HttpError, isUuid, route } from "@/lib/server/http";
export const dynamic = "force-dynamic";
const body = z.object({ role_id: z.uuid().optional(), job_title: z.string().trim().max(120).nullish(), status: z.enum(["ativo", "suspenso"]).optional() });
export const PATCH = route(async ({ db, org, params, json }) => {
  const v = body.parse(await json());
  const cols = Object.entries(v).filter(([, x]) => x !== undefined);
  if (!isUuid(params.id) || !cols.length) throw new HttpError(422, "Nada para salvar.");
  const r = await db((q) => q(`update organization_members set ${cols.map(([k], i) => `${k} = $${i + 3}`).join(", ")} where organization_id = $1 and id = $2 returning id`, [org, params.id, ...cols.map(([, x]) => x)]));
  if (!r.length) throw new HttpError(403, "Você não tem permissão para esta ação.");
});
export const DELETE = route(async ({ db, org, params }) => {
  if (!isUuid(params.id)) throw new HttpError(404, "Membro não encontrado.");
  const r = await db((q) => q("delete from organization_members where organization_id = $1 and id = $2 returning id", [org, params.id]));
  if (!r.length) throw new HttpError(403, "Você não tem permissão para esta ação.");
});
