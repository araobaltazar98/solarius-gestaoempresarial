import { z } from "zod";
import { ask, provider } from "@/lib/server/ai";
import { HttpError, route } from "@/lib/server/http";
export const dynamic = "force-dynamic"; export const maxDuration = 300;
const body = z.object({ id: z.uuid().nullish(), message: z.string().trim().min(2, "Escreva sua pergunta.").max(4000) });
export const POST = route(async ({ db, org, userId, json }) => {
  const v = body.parse(await json());
  const conv = v.id ? (await db((q) => q("select * from ai_conversations where id = $1 and organization_id = $2", [v.id, org])))[0] : null;
  if (v.id && !conv) throw new HttpError(404, "Conversa não encontrada.");
  await provider(org); await db((q) => q("select count_ai_message($1)", [org]));
  const past = (conv?.messages ?? []) as any[];
  const answer = await ask(userId, org, [...past.slice(-10).map((m) => ({ role: m.role, text: m.text })), { role: "user", text: v.message }]);
  const messages = JSON.stringify([...past, { role: "user", text: v.message, at: new Date().toISOString() }, { role: "assistant", ...answer, at: new Date().toISOString() }].slice(-80));
  return (await db((q) => (conv ? q("update ai_conversations set messages = $3, updated_at = now() where id = $1 and organization_id = $2 returning *", [conv.id, org, messages]) : q("insert into ai_conversations(organization_id, title, messages) values($1, left($2, 80), $3) returning *", [org, v.message, messages]))))[0];
});
