import "server-only";
import { freeSlots, phaseOf, SCHEDULING, windowSlots, type Scheduling } from "../journey";
import { addDays, today } from "../utils";
import { documentStatus, signatureLink } from "./autentique";
import { open } from "./crypto";
import { withSystem, type Q } from "./db";
import { googleEvent, googleEvents } from "./google";
import { HttpError } from "./http";
import { sendMail, smtpReady } from "./mail";

export const JOURNEY = `select j.*, o.company opp_company, o.decision_maker, o.phone, o.email, o.lost_reason, s.kind stage_kind, coalesce(c.trade_name, o.company) company, c.deleted_at client_deleted,
  p.status proposal_status, p.title proposal_title, p.number proposal_number, p.items, p.intro, p.terms, p.valid_until::text valid_until, p.monthly_total, p.one_time_total,
  m.starts_at meeting_at, m.meeting_url, m.duration_minutes, m.status meeting_status, g.name org_name, g.settings, g.is_demo
  from journeys j join organizations g on g.id = j.organization_id left join opportunities o on o.id = j.opportunity_id left join pipeline_stages s on s.id = o.stage_id left join clients c on c.id = j.client_id
  left join proposals p on p.id = j.proposal_id left join meetings m on m.id = j.meeting_id`;
export async function byToken(q: Q, token: string, lock = false) {
  if (!/^[\w-]{16,64}$/.test(token)) throw new HttpError(404, "Link não encontrado."); if (lock) await q("select 1 from journeys where token = $1 for update", [token]);
  const [j] = await q(`${JOURNEY} where j.token = $1`, [token]); if (!j || j.client_deleted) throw new HttpError(404, "Link não encontrado."); return j;
}
const hide = (v: string) => (v ? `${"•".repeat(Math.max(0, v.length - 4))}${v.slice(-4)}` : "");
/** Só o que o cliente pode ver. Documento aparece mascarado porque o link dispensa senha. */
export async function publicState(q: Q, j: any) {
  const phase = phaseOf(j); const d = j.contract_data ?? {}; const priced = ["enviada", "aceita"].includes(j.proposal_status); const open = !j.client_id || ["dados", "contrato"].includes(phase);
  const [r] = j.client_id ? await q("select exists(select 1 from performance_metrics where client_id = $1 and organization_id = $2) has", [j.client_id, j.organization_id]) : [{ has: false }];
  return {
    phase, company: j.company, first: (d.nome || j.decision_maker || "").trim().split(" ")[0] ?? "", brand: j.settings.brand?.name || "Arão Baltazar", accent: j.settings.brand?.accent ?? null, whatsapp: j.settings.whatsapp ?? "",
    contact: { nome: j.decision_maker ?? "", telefone: j.phone ?? "", email: j.email ?? "" },
    proposal: priced && phase !== "perdida" ? { title: j.proposal_title, number: j.proposal_number, items: j.items, intro: j.intro, terms: j.terms, valid_until: j.valid_until, monthly: j.monthly_total, once: j.one_time_total, answer: j.proposal_answer, question: j.question, expired: Boolean(j.valid_until && j.valid_until < today() && phase === "proposta_enviada") } : null,
    data: j.data_at ? { nome: d.nome, razao_social: d.razao_social, documento: hide(d.documento ?? ""), email: d.email, tipo: d.tipo, pagamento: d.pagamento, vencimento: d.vencimento, editable: open } : null,
    contract: { status: j.contract_status, link: j.contract_status === "enviado" ? j.sign_link : null, pdf: Boolean(j.contract_document_id) && j.contract_status === "assinado" },
    meeting: j.meeting_id && j.meeting_status !== "cancelada" ? { at: j.meeting_at, url: j.meeting_url, minutes: j.duration_minutes, done: j.meeting_status === "realizada", invited: Boolean(j.google_event_id) } : null,
    results: Boolean(j.client_id && (j.live_at || r.has)), signed: j.contract_status === "assinado",
  };
}
export async function results(q: Q, j: any, days: number) {
  const n = Math.min(Math.max(days, 7), 180); const from = addDays(today(), -n), prev = addDays(today(), -2 * n);
  const rows = await q("select day::text, sum(investment) investment, sum(impressions) impressions, sum(clicks) clicks, sum(leads) leads, sum(appointments) appointments, sum(sales) sales, sum(revenue) revenue from performance_metrics where organization_id = $1 and client_id = $2 and day > $3 and day <= app.today() group by day order by day", [j.organization_id, j.client_id, prev]);
  const targets = Object.fromEntries((await q("select metric, target from performance_targets where organization_id = $1 and client_id = $2", [j.organization_id, j.client_id])).map((t) => [t.metric, t.target]));
  return { days: n, performance: rows.filter((r) => r.day > from), previous: rows.filter((r) => r.day <= from), targets };
}
/** Avisa o gestor no sistema, nos webhooks e por e-mail (se houver SMTP). */
export async function tell(j: any, event: string, title: string, body: string) {
  await withSystem((q) => q("select app.journey_event($1,$2,$3,$4)", [j.id, event, title, body]));
  if (smtpReady() && !j.is_demo) { const [u] = await withSystem((q) => q(`select email from auth."user" where id = app.journey_owner($1)`, [j.id]).catch(() => [])); if (u) await sendMail(u.email, title, `${body}\n\n${process.env.APP_URL}/vendas/${j.id}`).catch((e) => console.error("e-mail:", e.message)); }
}
export async function markSigned(q: Q, id: string) {
  const [j] = await q("update journeys set contract_status = 'assinado', signed_at = now() where id = $1 and contract_status in ('enviado','nenhum') returning organization_id, client_id, contract_id", [id]); if (!j) return false;
  if (j.contract_id) await q("update contracts set status = 'ativo', signed_on = app.today(), start_date = coalesce(start_date, app.today()) where id = $1 and organization_id = $2 and status in ('rascunho','em_negociacao','aguardando_assinatura')", [j.contract_id, j.organization_id]);
  return true;
}
export async function autentique(org: string) { const [i] = await withSystem((q) => q("select secret_enc, config from integrations where organization_id = $1 and provider = 'autentique'", [org])); return i ? { token: open(i.secret_enc), email: (i.config.email ?? null) as string | null, sandbox: Boolean(i.config.sandbox), auto: Boolean(i.config.auto), months: Number(i.config.months ?? 12), sign_me: Boolean(i.config.sign_me) } : null; }
/** Pergunta à Autentique se o contrato foi assinado. No máximo uma vez a cada 20 segundos por contrato. */
export async function syncSignature(id: string) {
  const [j] = await withSystem((q) => q("update journeys set sign_checked_at = now() where id = $1 and contract_status = 'enviado' and sign_provider = 'autentique' and (sign_checked_at is null or sign_checked_at < now() - interval '20 seconds') returning *", [id])); if (!j) return;
  const a = await autentique(j.organization_id); if (!a) return; if (!j.sign_link) { const l = await signatureLink(a.token, j.sign_external_id, j.sign_email); if (l) await withSystem((q) => q("update journeys set sign_link = $2 where id = $1 and sign_external_id = $3", [id, l, j.sign_external_id])); }
  const s = await documentStatus(a.token, j.sign_external_id, j.sign_email, a.email); if (!s) return;
  const changed = await withSystem(async (q) => { if (s.owner) await q("update journeys set owner_signed_at = coalesce(owner_signed_at, now()) where id = $1", [id]); if (s.signed) return (await markSigned(q, id)) && "ok"; if (s.rejected) return (await q("update journeys set contract_status = 'recusado' where id = $1 and contract_status = 'enviado' returning id", [id])).length && "no"; return null; });
  if (changed) { const full = await withSystem(async (q) => (await q(`${JOURNEY} where j.id = $1`, [id]))[0]); await tell(full, changed === "ok" ? "jornada.assinado" : "jornada.recusado", changed === "ok" ? `${full.company} assinou o contrato` : `${full.company} recusou o contrato`, changed === "ok" ? "A escolha do horário da reunião já foi liberada." : "Fale com o cliente e envie uma nova versão."); }
}
export async function pendingSignatures(org?: string) {
  const l = await withSystem((q) => q("select id from journeys where contract_status = 'enviado' and sign_provider = 'autentique' and sent_at > now() - interval '60 days' and ($1::uuid is null or organization_id = $1) and ($1::uuid is not null or sign_checked_at is null or sign_checked_at < now() - interval '10 minutes') order by sign_checked_at nulls first limit 20", [org ?? null]));
  for (const x of l) await syncSignature(x.id).catch((e) => console.error("autentique:", e.message));
}
const config = (j: any): Scheduling => ({ ...SCHEDULING, ...j.settings.scheduling });
async function free(q: Q, j: any, cfg: Scheduling) {
  const now = Date.now(); const to = now + (cfg.horizon_days + 2) * 86_400_000;
  const own = (await q("select extract(epoch from starts_at) * 1000 s, coalesce(duration_minutes, 60) d from meetings where organization_id = $1 and status = 'agendada' and id is distinct from $2 and starts_at between now() - interval '1 day' and to_timestamp($3)", [j.organization_id, j.meeting_id, to / 1000])).map((m) => ({ start: Number(m.s), end: Number(m.s) + m.d * 60_000 }));
  // Sem a agenda não dá para saber o que está livre: melhor pedir para tentar de novo do que oferecer um horário ocupado
  const g = await googleEvents(j.organization_id, now - 86_400_000, to).catch((e) => { console.error("google agenda:", e.message); throw new HttpError(503, "Não consegui abrir a agenda agora. Tente de novo em instantes ou me chame no WhatsApp."); });
  const busy = [...own, ...(g ?? []).filter((e) => !e.open && !e.free && e.id !== j.google_event_id)];
  return g && cfg.source === "google" ? windowSlots(now, cfg, g.filter((e) => e.open), busy) : freeSlots(now, cfg, busy);
}
export async function slots(j: any) { const cfg = config(j); return { minutes: cfg.duration, days: await withSystem((q) => free(q, j, cfg)) }; }
/** O que o cliente veria agora, para o gestor conferir. */
export async function previewSlots(org: string, settings: any) { const r = await slots({ organization_id: org, settings, meeting_id: null, google_event_id: null }); return { days: r.days.length, times: r.days.reduce((n, d) => n + d.times.length, 0) }; }
export async function book(token: string, at: string) {
  const title = (c: string) => `Reunião de onboarding: ${c}`;
  const j = await withSystem(async (q) => {
    const j = await byToken(q, token, true); if (j.contract_status !== "assinado" || j.meeting_status === "realizada") throw new HttpError(409, "A reunião ainda não está liberada.");
    if (j.meeting_at && j.meeting_status === "agendada" && Date.parse(j.meeting_at) < Date.now() + 3 * 3_600_000) throw new HttpError(409, "Está muito perto do horário para remarcar por aqui. Fale comigo no WhatsApp.");
    await q("select pg_advisory_xact_lock(hashtext('agenda:' || $1))", [j.organization_id]); const cfg = config(j);
    if (!(await free(q, j, cfg)).some((d) => d.times.includes(at))) throw new HttpError(409, "Este horário acabou de ser ocupado. Escolha outro.");
    if (j.meeting_id) await q("update meetings set starts_at = $2, status = 'agendada' where id = $1", [j.meeting_id, at]);
    else { const [m] = await q("insert into meetings(organization_id, client_id, title, meeting_type, status, starts_at, duration_minutes, owner_id) values($1,$2,$3,'kickoff','agendada',$4,$5,app.journey_owner($6)) returning id", [j.organization_id, j.client_id, title(j.company), at, cfg.duration, j.id]); await q("update journeys set meeting_id = $2 where id = $1", [j.id, m.id]); j.meeting_id = m.id; }
    return { ...j, minutes: cfg.duration };
  });
  let warn = "";
  try { const e = await googleEvent(j.organization_id, { id: j.google_event_id, title: title(j.company), description: `Acompanhe tudo pelo seu link: ${process.env.APP_URL}/c/${token}`, start: at, minutes: j.minutes, guest: j.contract_data?.email ?? j.email, key: j.meeting_id });
    if (e) await withSystem(async (q) => { await q("update journeys set google_event_id = $2 where id = $1", [j.id, e.id]); if (e.url) await q("update meetings set meeting_url = $2 where id = $1", [j.meeting_id, e.url]); }); }
  catch (e) { console.error("google agenda:", (e as Error).message); warn = " O evento não entrou no Google Agenda; confira a conexão em Integrações."; }
  const when = new Date(at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  await tell(j, "jornada.reuniao", `${j.company} ${j.google_event_id || j.meeting_at ? "remarcou" : "marcou"} a reunião de onboarding`, `${when}.${warn}`);
}
