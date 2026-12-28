import { z } from "zod";
import { HttpError, isUuid, route } from "@/lib/server/http";
import { deliverWebhooks } from "@/lib/server/jobs";
import { withSystem } from "@/lib/server/db";
export const dynamic = "force-dynamic";
export const PATCH = route(async ({ db, org, params, json }) => {
  const { is_active } = z.object({ is_active: z.boolean() }).parse(await json());
  if (!isUuid(params.id) || !(await db((q) => q("update webhooks set is_active = $3 where id = $1 and organization_id = $2 returning id", [params.id, org, is_active]))).length) throw new HttpError(404, "Webhook não encontrado.");
});
/** Envia um evento de teste agora e devolve o resultado real da chamada. */
export const POST = route(async ({ db, org, params }) => {
  if (!isUuid(params.id) || !(await db((q) => q("select id from webhooks where id = $1 and organization_id = $2 and app.has_perm($2,'automations.manage')", [params.id, org]))).length) throw new HttpError(404, "Webhook não encontrado.");
  const [d] = await withSystem((q) => q("insert into webhook_deliveries(organization_id, webhook_id, event, payload) values($1,$2,'teste','{\"evento\":\"teste\",\"dados\":{\"mensagem\":\"Teste do Arão Baltazar\"}}') returning id", [org, params.id]));
  await deliverWebhooks();
  return (await db((q) => q("select status, response_code, error from webhook_deliveries where id = $1", [d.id])))[0];
});
