import { z } from "zod";
import { EVENTS } from "@/lib/domain";
import { seal, token } from "@/lib/server/crypto";
import { route } from "@/lib/server/http";
import { assertPublicUrl } from "@/lib/server/net";
export const dynamic = "force-dynamic";
const body = z.object({ name: z.string().trim().min(2, "Dê um nome ao webhook.").max(80), url: z.string().trim().max(2000), events: z.array(z.enum(EVENTS.map((e) => e.value) as [string, ...string[]])).min(1, "Escolha ao menos um evento.") });
export const POST = route(async ({ db, org, json }) => {
  const v = body.parse(await json()); assertPublicUrl(v.url); const secret = token("whsec_");
  await db((q) => q("insert into webhooks(organization_id, name, url, events, secret_enc) values($1,$2,$3,$4,$5)", [org, v.name, v.url, v.events, seal(secret)]));
  return { secret };
});
