import { z } from "zod";
import { provider, summarizeMeeting } from "@/lib/server/ai";
import { HttpError, isUuid, route } from "@/lib/server/http";
export const dynamic = "force-dynamic"; export const maxDuration = 300;
export const POST = route(async ({ db, org, params }) => {
  if (!isUuid(params.id)) throw new HttpError(404, "Reunião não encontrada.");
  const [m] = await db((q) => q("select m.title, to_char(m.starts_at at time zone 'America/Sao_Paulo','YYYY-MM-DD') starts_at, c.trade_name client_name, (select string_agg(content, E'\\n' order by created_at) from meeting_transcripts t where t.meeting_id = m.id) transcript, app.has_perm($2,'meetings.write') ok from meetings m join clients c on c.id = m.client_id where m.id = $1 and m.organization_id = $2", [params.id, org]));
  if (!m) throw new HttpError(404, "Reunião não encontrada."); if (!m.ok) throw new HttpError(403, "Você não tem permissão para esta ação.");
  if (!m.transcript) throw new HttpError(409, "Adicione a transcrição antes de gerar o resumo.");
  await provider(org); await db((q) => q("select count_ai_message($1)", [org]));
  const s = await summarizeMeeting(org, m, m.transcript);
  return (await db((q) => q("insert into meeting_summaries(organization_id, meeting_id, content, model) values($1,$2,$3,$4) on conflict (meeting_id) do update set content = excluded.content, model = excluded.model, status = 'rascunho' returning *", [org, params.id, s.content, s.model])))[0];
});
const item = z.object({ texto: z.string().max(400) }).loose();
const approve = z.object({ content: z.object({ resumo: z.string().max(4000), mensagem: z.string().max(4000), decisoes: z.array(item).max(40), tarefas: z.array(item).max(40), problemas: z.array(item).max(40), oportunidades: z.array(item).max(40), insatisfacao: z.array(item).max(40), proximos_passos: z.array(item).max(40) }), tasks: z.array(z.object({ title: z.string().trim().min(2, "Toda tarefa precisa de um título.").max(200), assignee_id: z.uuid().nullish(), due_on: z.iso.date().nullish() })).max(40) });
/** Revisão humana: só aqui as tarefas marcadas são criadas e as decisões registradas. */
export const PUT = route(async ({ db, org, params, json }) => {
  const v = approve.parse(await json()); if (!isUuid(params.id)) throw new HttpError(404, "Reunião não encontrada.");
  await db(async (q) => {
    if (!(await q("update meeting_summaries set content = $3, status = 'aprovado' where meeting_id = $1 and organization_id = $2 and status = 'rascunho' returning id", [params.id, org, v.content])).length) throw new HttpError(409, "Este resumo já foi aprovado ou não existe.");
    const [m] = await q("update meetings set decisions = coalesce(nullif(decisions, ''), $3) where id = $1 and organization_id = $2 returning client_id", [params.id, org, v.content.decisoes.map((d) => "- " + d.texto).join("\n") || null]);
    for (const t of v.tasks) await q("insert into tasks(organization_id, client_id, meeting_id, title, assignee_id, due_on) values($1,$2,$3,$4,$5,$6)", [org, m.client_id, params.id, t.title, t.assignee_id ?? null, t.due_on ?? null]);
  });
  return { created: v.tasks.length };
});
