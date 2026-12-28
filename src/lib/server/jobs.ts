import "server-only";
import { EVENTS, label } from "../domain";
import { open, sign } from "./crypto";
import { withSystem, type Q } from "./db";
import { sendMail, smtpReady } from "./mail";
import { pendingSignatures } from "./journey";
import { syncMeta } from "./meta";
import { postPublic } from "./net";

const fill = (t: string, p: any) => t.replace(/\{\{\s*([\w]+)\s*\}\}/g, (_, k) => String(p[k] ?? ""));
export function matches(conds: { field: string; op: string; value: string }[], p: Record<string, unknown>) {
  return conds.every((c) => { const v = p[c.field]; const a = String(v ?? "").toLowerCase(), b = c.value.trim().toLowerCase();
    return c.op === "igual" ? a === b : c.op === "diferente" ? a !== b : c.op === "contem" ? a.includes(b) : v == null ? false : c.op === "maior" ? Number(v) > Number(b.replace(",", ".")) : Number(v) < Number(b.replace(",", ".")); });
}
async function summary(q: Q, org: string) {
  const [o] = await q(`select o.name, (select count(*) from clients c where c.organization_id = o.id and c.deleted_at is null and c.status = 'ativo') clients, (select coalesce(sum(amount), 0) from contract_mrr_at(o.id, app.today())) mrr,
    (select coalesce(sum(amount), 0) from transactions_view t where t.organization_id = o.id and t.kind = 'receita' and t.effective_status = 'atrasado' and t.dre_group <> 'verba_midia') overdue from organizations o where o.id = $1`, [org]);
  const alerts = await q("select title, body from alerts where organization_id = $1 and status = 'aberto' order by (severity = 'critico') desc, created_at desc limit 15", [org]);
  const b = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  return { subject: `Resumo de ${o.name}`, text: `Resumo de ${o.name}\n\nClientes ativos: ${o.clients}\nMRR: ${b(o.mrr)}\nRecebimentos atrasados: ${b(o.overdue)}\n\nAlertas abertos: ${alerts.length || "nenhum"}\n${alerts.map((a) => `- ${a.title}${a.body ? ` (${a.body})` : ""}`).join("\n")}\n\n${process.env.APP_URL}` };
}
async function act(q: Q, a: any, p: any): Promise<string> {
  const c = a.action_config ?? {};
  if (a.action_type === "criar_tarefa") {
    const [t] = await q(`insert into tasks(organization_id, client_id, title, priority, assignee_id, due_on, created_by) values($1, (select id from clients where id = $2 and organization_id = $1), left($3, 200), $4, (select user_id from organization_members where organization_id = $1 and user_id = $5 and status = 'ativo'), app.today() + $6::int, $7) returning title`,
      [a.organization_id, p.client_id ?? null, fill(c.title ?? a.name, p), c.priority ?? "media", c.assignee_id || null, Number(c.due_days ?? 3), a.created_by]); return `Tarefa criada: ${t.title}`;
  }
  if (a.action_type === "notificar") { await q("select app.notify($1, $2, $3, $4, $5)", [a.organization_id, c.user_id, a.name, fill(c.message || label(EVENTS, a.trigger_event), p), p.client_id ? `/clientes/${p.client_id}` : null]); return "Notificação enviada"; }
  if (!smtpReady()) throw new Error("E-mail (SMTP) não configurado no servidor.");
  const s = await summary(q, a.organization_id); await sendMail(c.email, s.subject, s.text); return `Resumo enviado para ${c.email}`;
}
export async function processEvents() {
  return withSystem(async (q) => {
    const events = await q("select * from event_outbox where processed_at is null order by id limit 50 for update skip locked");
    for (const e of events) {
      await q(`insert into webhook_deliveries(organization_id, webhook_id, event, payload) select organization_id, id, $2, $3 from webhooks where organization_id = $1 and is_active and $2 = any(events)`, [e.organization_id, e.event, { evento: e.event, id: e.id, criado_em: e.created_at, dados: e.payload }]);
      for (const a of await q("select * from automations where organization_id = $1 and is_active and trigger_event = $2", [e.organization_id, e.event])) {
        let status = "ok", detail = ""; await q("savepoint a");
        try { if (!matches(a.conditions, e.payload)) { status = "ignorada"; detail = "Condições não atendidas"; } else detail = await act(q, a, e.payload); await q("release savepoint a"); }
        catch (x) { await q("rollback to savepoint a"); status = "erro"; detail = (x as Error).message; }
        await q("insert into automation_runs(organization_id, automation_id, event_id, status, detail) values($1,$2,$3,$4,left($5, 500))", [e.organization_id, a.id, e.id, status, detail]);
      }
      await q("update event_outbox set processed_at = now() where id = $1", [e.id]);
    }
    return events.length;
  });
}
/** Entrega com assinatura HMAC e novas tentativas em 1, 5, 30 e 120 minutos. */
export async function deliverWebhooks() {
  // Reserva antes de enviar: a transação não fica aberta durante a chamada externa
  const due = await withSystem((q) => q(`update webhook_deliveries d set attempts = attempts + 1, next_try_at = now() + interval '10 minutes' from webhooks w where w.id = d.webhook_id and d.id in (select id from webhook_deliveries where status = 'pendente' and next_try_at <= now() order by next_try_at limit 20 for update skip locked) returning d.id, d.event, d.payload, d.attempts, w.url, w.secret_enc, w.is_active`));
  await Promise.all(due.map(async (d) => {
    let code: number | null = null, error: string | null = null; const body = JSON.stringify(d.payload);
    try { if (!d.is_active) throw new Error("Webhook desativado."); code = await postPublic(d.url, body, { "x-solarius-event": d.event, "x-solarius-delivery": d.id, "x-solarius-signature": "sha256=" + sign(open(d.secret_enc), body) }); if (code < 200 || code > 299) error = `Resposta ${code}`; } catch (e) { error = (e as Error).message; }
    const wait = [1, 5, 30, 120][d.attempts - 1];
    await withSystem((q) => q("update webhook_deliveries set status = $2, response_code = $3, error = $4, next_try_at = now() + make_interval(mins => $5) where id = $1", [d.id, !error ? "entregue" : wait ? "pendente" : "falhou", code, error?.slice(0, 300) ?? null, wait ?? 0]));
  }));
  return due.length;
}
export async function daily() {
  const orgs = await withSystem((q) => q("select o.id, o.settings, o.is_demo, j.last_daily::text d, j.last_weekly::text w, j.last_monthly::text m, app.today()::text t, extract(isodow from app.today())::int dow, extract(day from app.today())::int dom from organizations o left join org_jobs j on j.organization_id = o.id where j.last_daily is distinct from app.today()"));
  for (const o of orgs) {
    const run = async (n: string, f: () => Promise<unknown>) => { try { await f(); } catch (e) { console.error(`rotina ${n} (${o.id}):`, (e as Error).message); } };
    if (o.settings.auto_billing !== false && !o.is_demo) await run("cobrança", () => withSystem((q) => q("select generate_month($1, app.today())", [o.id])));
    if (!o.is_demo && (await withSystem((q) => q("select 1 from integrations where organization_id = $1 and provider = 'meta_ads'", [o.id]))).length) await run("meta", () => syncMeta(o.id));
    await run("saúde", () => withSystem((q) => q("select refresh_health($1)", [o.id])));
    await run("alertas", () => withSystem((q) => q("select refresh_alerts($1)", [o.id])));
    if (Number(o.settings.transcript_retention_months) > 0) await run("retenção", () => withSystem((q) => q("delete from meeting_transcripts where organization_id = $1 and created_at < now() - make_interval(months => $2)", [o.id, Number(o.settings.transcript_retention_months)])));
    const week = o.dow === 1 && o.w !== o.t, mon = o.dom === 1 && o.m !== o.t;
    await withSystem(async (q) => {
      if (week) await q("select app.emit($1, 'agenda.semanal', '{}')", [o.id]); if (mon) await q("select app.emit($1, 'agenda.mensal', '{}')", [o.id]);
      await q("insert into org_jobs values($1, app.today(), case when $2 then app.today() end, case when $3 then app.today() end) on conflict (organization_id) do update set last_daily = app.today(), last_weekly = coalesce(excluded.last_weekly, org_jobs.last_weekly), last_monthly = coalesce(excluded.last_monthly, org_jobs.last_monthly)", [o.id, week, mon]);
    });
  }
  if (orgs.length) await withSystem(async (q) => { await q("delete from event_outbox where processed_at < now() - interval '30 days'"); await q("delete from webhook_deliveries where created_at < now() - interval '60 days'"); await q("delete from automation_runs where created_at < now() - interval '90 days'"); await q("delete from notifications where created_at < now() - interval '120 days'"); });
}
let busy = false, hour = -1;
export async function tick() {
  if (busy) return; busy = true;
  try { await daily(); while ((await processEvents()) === 50); while ((await deliverWebhooks()) === 20); await pendingSignatures();
    const h = new Date().getHours(); if (h !== hour) { hour = h; for (const o of await withSystem((q) => q("select id from organizations"))) await withSystem((q) => q("select refresh_alerts($1)", [o.id])); }
  } catch (e) { console.error("rotinas:", (e as Error).message); } finally { busy = false; }
}
const g = globalThis as unknown as { _jobs?: NodeJS.Timeout };
export function startJobs() { if (!g._jobs) { g._jobs = setInterval(tick, Number(process.env.JOBS_INTERVAL_MS ?? 30_000)); setTimeout(tick, 3000); } }
