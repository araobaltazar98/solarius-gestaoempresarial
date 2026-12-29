import { z } from "zod";
import { SUGGESTED_SERVICES } from "@/lib/suggested";
import { ALLOCATION, HEALTH, validTaxId } from "@/lib/domain";
import { LOST } from "@/lib/journey";
import { DEFAULT_TEMPLATE } from "@/lib/server/contract";
import { METRICS } from "@/lib/perf";
import { CAPACITY } from "@/lib/server/ai";
import { token } from "@/lib/server/crypto";
import { syncMeta } from "@/lib/server/meta";
import { dropFile } from "@/lib/server/files";
import { HttpError, route } from "@/lib/server/http";
import type { Q } from "@/lib/server/db";
export const dynamic = "force-dynamic";

const nul = <T extends z.ZodType>(t: T) => z.preprocess((v) => (v === "" || v === undefined ? null : v), t.nullable());
const id = nul(z.uuid());
type Fn = { schema: z.ZodType; run: (q: Q, org: string, v: any, after: (() => Promise<unknown>)[]) => Promise<unknown> };
const period = z.object({ from: z.iso.date("Período inválido."), to: z.iso.date("Período inválido.") }).refine((v) => v.from <= v.to, "A data inicial deve vir antes da final.");
const pct = z.number().min(0).max(100);
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Horário inválido.");
const settings = z.object({
  allocation_method: z.enum(ALLOCATION.map((a) => a.value) as [string, ...string[]]), auto_billing: z.boolean(), transcript_retention_months: z.number().int().min(0).max(120),
  health: z.object({ ...Object.fromEntries(HEALTH.map((h) => [h.value, pct])), min_coverage: pct }).refine((h: any) => HEALTH.reduce((t, x) => t + h[x.value], 0) === 100, "Os pesos precisam somar 100%."),
  niche_metrics: z.record(z.string().max(80), z.array(z.enum(METRICS.map((m) => m.key) as [string, ...string[]])).min(1, "Escolha ao menos um indicador.").max(METRICS.length)),
  whatsapp: z.string().transform((v) => v.replace(/\D/g, "")).refine((v) => !v || (v.length >= 10 && v.length <= 13), "Confira o WhatsApp, com DDD."), advanced: z.boolean(), contract_template: z.string().trim().max(60_000),
  provider: z.object({ name: z.string().trim().max(200), tax_id: z.string().trim().transform((v) => v.replace(/[^0-9a-z]/gi, "").toUpperCase()).refine((v) => !v || validTaxId(v), "Confira o CNPJ ou CPF."), address: z.string().trim().max(400), city: z.string().trim().max(120), email: z.union([z.literal(""), z.email("Confira o e-mail.")]) }),
  scheduling: z.object({ source: z.enum(["google", "fixo"]).default("google"), days: z.array(z.number().int().min(0).max(6)).min(1, "Escolha ao menos um dia."), start: hhmm, end: hhmm, break_start: hhmm, break_end: hhmm, duration: z.number().int().min(15).max(240), notice_hours: z.number().int().min(0).max(168), horizon_days: z.number().int().min(1).max(60) }).refine((v) => v.start < v.end, "O fim do dia precisa ser depois do início."),
  brand: z.object({ name: z.string().trim().max(60), accent: z.string().regex(/^#[0-9a-f]{6}$/i, "Cor inválida.") }),
}).partial();
const perm = async (q: Q, org: string, p: string) => { if (!(await q("select app.has_perm($1,$2) ok", [org, p]))[0].ok) throw new HttpError(403, "Você não tem permissão para esta ação."); };
/** Refaz o mês corrente na hora, para imposto e comissão em % acompanharem a receita que mudou. */
const refresh = (q: Q, org: string) => q("select generate_month(id, app.today()) from organizations where id = $1 and coalesce((settings ->> 'auto_billing')::boolean, true) and app.has_perm($1,'finance.write')", [org]);
const fns: Record<string, Fn> = {
  dre: { schema: z.object({ from: z.iso.date(), to: z.iso.date(), basis: z.enum(["competencia", "caixa"]) }), run: async (q, org, v) => { await perm(q, org, "finance.read"); return q("select * from dre_facts($1,$2,$3,$4)", [org, v.from, v.to, v.basis]); } },
  cash_flow: { schema: period, run: async (q, org, v) => { await perm(q, org, "finance.read"); return q("select day::text, realized_in, realized_out, expected_in, expected_out, media_in, media_out from cash_flow($1,$2,$3)", [org, v.from, v.to]); } },
  margin_facts: { schema: z.any(), run: async (q, org) => (await q("select margin_facts($1, app.today()) f", [org]))[0].f },
  save_costs: {
    schema: z.object({ items: z.array(z.object({ id, category_id: z.uuid(), description: z.string().trim().min(2, "Dê um nome para cada custo.").max(200), mode: z.enum(["valor", "pct"]), value: z.number("Informe o valor.").gt(0, "O valor precisa ser maior que zero.").max(999_999_999, "Valor alto demais.") }).refine((v) => v.mode === "valor" || v.value <= 100, "O percentual vai até 100%.")).max(300), removed: z.array(z.uuid()).max(300) }),
    run: async (q, org, v) => {
      const [{ ok, key }] = await q("select app.has_perm($1,'finance.write') ok, to_char(app.today(), 'YYYY-MM') key from organizations where id = $1", [org]); if (!ok) throw new HttpError(403, "Você não tem permissão para esta ação.");
      const open = "organization_id = $1 and recurring_id = any($2) and auto_key like '%:' || $3 and status = 'aberto'";
      if (v.removed.length) { await q(`delete from financial_transactions where ${open}`, [org, v.removed, key]); await q("delete from recurring_transactions where organization_id = $1 and id = any($2) and kind = 'despesa'", [org, v.removed]); }
      for (const i of v.items) {
        const val = [org, i.category_id, i.description, i.mode === "valor" ? i.value : null, i.mode === "pct" ? i.value : null];
        if (!i.id) { await q("insert into recurring_transactions(organization_id, kind, category_id, description, amount, pct, due_day, starts_on) values($1,'despesa',$2,$3,$4,$5,10,app.today())", val); continue; }
        if (!(await q("update recurring_transactions set category_id = $2, description = $3, amount = $4, pct = $5 where organization_id = $1 and id = $6 and kind = 'despesa' and interval_months = 1 returning id", [...val, i.id])).length) throw new HttpError(409, "Um dos custos foi alterado em outro lugar. Atualize a página.");
        // o lançamento deste mês, se ainda não foi pago, acompanha o novo valor
        await q(`update financial_transactions set description = $4, amount = coalesce($5, amount) where ${open}`, [org, [i.id], key, i.description, val[3]]);
      }
      await refresh(q, org);
    },
  },
  finance_summary: { schema: period, run: async (q, org, v) => (await q("select finance_summary($1,$2,$3) f", [org, v.from, v.to]))[0].f },
  profitability: { schema: period, run: async (q, org, v) => (await q("select profitability_facts($1,$2,$3) f", [org, v.from, v.to]))[0].f },
  generate_month: { schema: z.object({ month: z.iso.date() }), run: async (q, org, v) => (await q("select generate_month($1,$2) created", [org, v.month]))[0] },
  bulk_pay: { schema: z.object({ ids: z.array(z.uuid()).min(1).max(200), paid_on: z.iso.date() }), run: async (q, org, v) => ({ updated: (await q("update financial_transactions set status = 'pago', paid_on = $3 where organization_id = $1 and id = any($2) and status = 'aberto' returning id", [org, v.ids, v.paid_on])).length }) },
  agenda: { schema: period, run: (q, org, v) => q("select kind, id, day::text, at, title, subtitle, done, owner_id from agenda($1,$2,$3) order by day, at nulls last, title", [org, v.from, v.to]) },
  approve_task: { schema: z.object({ id: z.uuid() }), run: async (q, org, v) => { await q("select approve_task($1,$2)", [org, v.id]); } },
  convert_opportunity: { schema: z.object({ id: z.uuid(), template_id: id, start: nul(z.iso.date()) }), run: async (q, org, v) => (await q("select convert_opportunity($1,$2,$3,$4) id", [org, v.id, v.template_id, v.start]))[0] },
  journey_create: { schema: z.object({ company: z.string().trim().min(2, "Informe o nome da empresa.").max(160), contact: z.string().trim().min(2, "Informe o nome do contato.").max(160), phone: nul(z.string().trim().max(40)), email: nul(z.email("Confira o e-mail.")) }), run: async (q, org, v) => (await q("select journey_create($1,$2,$3,$4,$5,$6) id", [org, token(""), v.company, v.contact, v.phone, v.email]))[0] },
  journey_for_client: { schema: z.object({ client_id: z.uuid() }), run: async (q, org, v) => (await q("select journey_for_client($1,$2,$3) id", [org, v.client_id, token("")]))[0] },
  journey_convert: { schema: z.object({ id: z.uuid() }), run: async (q, org, v) => ({ client_id: (await q("select journey_convert($1,$2) c", [org, v.id]))[0].c }) },
  journey_decline: { schema: z.object({ id: z.uuid(), reason: z.enum(LOST as [string, ...string[]], "Escolha o motivo."), detail: nul(z.string().trim().max(1000)) }).refine((v) => v.reason !== "Outro" || v.detail, "Escreva qual foi o motivo."), run: async (q, org, v) => { await q("select journey_decline($1,$2,$3,$4)", [org, v.id, v.reason, v.detail]); } },
  journey_reopen: { schema: z.object({ id: z.uuid() }), run: async (q, org, v) => { await q("select journey_reopen($1,$2)", [org, v.id]); } },
  journey_send: { schema: z.object({ id: z.uuid(), proposal_id: z.uuid() }), run: async (q, org, v) => { const [j] = await q("update journeys set proposal_id = $3, proposal_answer = null, proposal_answer_at = null, question = null, proposal_viewed_at = null, briefing_at = coalesce(briefing_at, now()) where id = $1 and organization_id = $2 and client_id is null and exists (select 1 from proposals where id = $3 and opportunity_id = journeys.opportunity_id) returning opportunity_id", [v.id, org, v.proposal_id]); if (!j) throw new HttpError(409, "Não foi possível liberar a proposta."); await q("update proposals set status = 'enviada', sent_on = app.today() where id = $1", [v.proposal_id]); await q("update opportunities o set monthly_value = p.monthly_total, one_time_value = nullif(p.one_time_total, 0) from proposals p where p.id = $2 and o.id = $1", [j.opportunity_id, v.proposal_id]); await q("select app.journey_stage($1, 'Proposta enviada')", [j.opportunity_id]); } },
  journey_contact: { schema: z.object({ id: z.uuid(), company: z.string().trim().min(2, "Informe o nome da empresa.").max(160), contact: z.string().trim().min(2, "Informe o nome do contato.").max(160), phone: nul(z.string().trim().max(40)), email: nul(z.email("Confira o e-mail.")) }), run: async (q, org, v) => { if (!(await q("update opportunities o set company = $3, decision_maker = $4, phone = $5, email = $6 from journeys j where j.id = $1 and j.organization_id = $2 and o.id = j.opportunity_id returning o.id", [v.id, org, v.company, v.contact, v.phone, v.email])).length) throw new HttpError(404, "Não encontrado."); } },
  journey_live: { schema: z.object({ id: z.uuid() }), run: async (q, org, v) => { const [j] = await q("update journeys set live_at = now() where id = $1 and organization_id = $2 and contract_status = 'assinado' returning client_id, meeting_id", [v.id, org]); if (!j) throw new HttpError(409, "O contrato ainda não foi assinado."); await q("update clients set status = 'ativo' where id = $1 and status = 'onboarding'", [j.client_id]); if (j.meeting_id) await q("update meetings set status = 'realizada' where id = $1 and status = 'agendada' and starts_at < now()", [j.meeting_id]); } },
  journey_renew: { schema: z.object({ id: z.uuid() }), run: async (q, org, v) => { if (!(await q("update journeys set token = $3 where id = $1 and organization_id = $2 returning id", [v.id, org, token("")])).length) throw new HttpError(404, "Não encontrado."); } },
  contract_template: { schema: z.any(), run: async () => ({ text: DEFAULT_TEMPLATE }) },
  capacity: { schema: z.any(), run: async (q, org) => { await perm(q, org, "tasks.read"); return q(CAPACITY, [org]); } },
  performance: { schema: z.object({ from: z.iso.date(), to: z.iso.date(), client_id: id, platform: nul(z.string().max(20)) }), run: async (q, org, v) => { await perm(q, org, "performance.read"); return q("select * from performance_rows($1,$2,$3,$4,$5)", [org, v.from, v.to, v.client_id, v.platform]); } },
  refresh_health: { schema: z.object({ client_id: id }), run: async (q, org, v) => { await q("select refresh_health($1,$2)", [org, v.client_id]); } },
  refresh_alerts: { schema: z.any(), run: async (q, org) => { await q("select refresh_alerts($1)", [org]); } },
  set_alert: { schema: z.object({ id: z.uuid(), status: z.enum(["aberto", "ignorado"]) }), run: async (q, org, v) => { if (!(await q("update alerts set status = $3, closed_at = case when $3 = 'ignorado' then now() end where id = $1 and organization_id = $2 and status <> 'resolvido' returning id", [v.id, org, v.status])).length) throw new HttpError(404, "Alerta não encontrado."); } },
  read_notifications: { schema: z.object({ id }), run: async (q, org, v) => { await q("update notifications set read_at = now() where organization_id = $1 and read_at is null and ($2::uuid is null or id = $2)", [org, v.id]); } },
  survey_link: { schema: z.object({ client_id: z.uuid("Selecione o cliente."), kind: z.enum(["nps", "csat"]), respondent: nul(z.string().trim().max(160)) }), run: async (q, org, v) => { const t = token(""); await q("insert into satisfaction_surveys(organization_id, client_id, kind, respondent, status, token, expires_at) values($1,$2,$3,$4,'enviada',$5, now() + interval '30 days')", [org, v.client_id, v.kind, v.respondent, t]); return { link: `${process.env.APP_URL}/pesquisa/${t}` }; } },
  sync_meta: { schema: z.object({ days: z.number().int().min(1).max(90) }), run: async (q, org, v, after) => { await perm(q, org, "performance.write"); after.push(async () => { v.result = await syncMeta(org, v.days); }); return v; } },
  ai_status: { schema: z.any(), run: async (q, org) => (await q("select ai_status($1) s", [org]))[0].s },
  update_settings: { schema: settings, run: async (q, org, v) => { if (!(await q("update organizations set settings = settings || $2::jsonb where id = $1 returning id", [org, JSON.stringify(v)])).length) throw new HttpError(403, "Você não tem permissão para esta ação."); } },
  set_hours: { schema: z.object({ user_id: z.uuid(), weekly_hours: z.number().min(0).max(80) }), run: async (q, org, v) => { if (!(await q("update organization_members set weekly_hours = $3 where organization_id = $1 and user_id = $2 returning id", [org, v.user_id, v.weekly_hours])).length) throw new HttpError(403, "Você não tem permissão para esta ação."); } },
  test_clients: { schema: z.any(), run: async (q, org) => { await q("select create_test_clients($1)", [org]); } },
  delete_test_clients: { schema: z.any(), run: async (q, org, _v, after) => { const [{ f }] = await q("select delete_test_clients($1) f", [org]); after.push(...(f as string[]).map((p) => () => dropFile(p))); } },
  portal: { schema: z.object({ client_id: id, days: z.number().int().min(7).max(180) }), run: async (q, org, v) => (await q("select portal_data($1,$2,$3) d", [org, v.client_id, v.days]))[0].d },
  portal_task: { schema: z.object({ id: z.uuid(), done: z.boolean() }), run: async (q, org, v) => { await q("select portal_complete_task($1,$2,$3)", [org, v.id, v.done]); } },
  platform: { schema: z.any(), run: async (q) => (await q("select platform_overview() o"))[0].o },
  platform_subscription: { schema: z.object({ org: z.uuid(), plan_key: z.string().max(40), status: z.enum(["teste", "ativa", "suspensa", "cancelada"]), trial_ends_on: nul(z.iso.date()), renews_on: nul(z.iso.date()), price_monthly: nul(z.number().min(0).max(999999)), notes: nul(z.string().max(1000)) }), run: async (q, _o, { org, ...p }) => { await q("select platform_set_subscription($1,$2)", [org, p]); } },
  platform_plan: { schema: z.object({ key: z.string().max(40), name: z.string().trim().min(2, "Dê um nome ao plano.").max(60), price_monthly: nul(z.number().min(0)), max_clients: nul(z.number().int().min(1)), max_members: nul(z.number().int().min(1)), max_ai_messages: nul(z.number().int().min(0)), max_storage_mb: nul(z.number().int().min(1)) }), run: async (q, _o, v) => { await q("select platform_set_plan($1)", [v]); } },
  dashboard: {
    schema: z.object({ from: z.iso.date(), to: z.iso.date(), niche: nul(z.string().max(80)), owner_id: id, service_id: id, client_id: id, status: nul(z.string().max(20)) }).refine((v) => v.from <= v.to, "A data inicial deve vir antes da final."),
    run: async (q, org, v) => (await q("select dashboard_facts($1,$2,$3,$4,$5,$6,$7,$8) f", [org, v.from, v.to, v.niche, v.owner_id, v.service_id, v.client_id, v.status]))[0].f,
  },
  search: { schema: z.object({ q: z.string().trim().min(2).max(80) }), run: (q, org, v) => q("select * from global_search($1,$2)", [org, v.q]) },
  start_onboarding: {
    schema: z.object({ client_id: z.uuid("Selecione o cliente."), template_id: z.uuid("Selecione o modelo."), start: nul(z.iso.date()), owner_id: id }),
    run: async (q, org, v) => (await q("select start_onboarding($1,$2,$3,$4,$5) id", [org, v.client_id, v.template_id, v.start, v.owner_id]))[0],
  },
  update_organization: {
    schema: z.object({ name: z.string().trim().min(2, "Informe o nome.").max(120), contract_alert_days: z.array(z.number().int().min(1).max(365)).min(1, "Informe ao menos um prazo.").max(10) }),
    run: async (q, org, v) => {
      const r = await q("update organizations set name = $2, settings = settings || $3::jsonb where id = $1 returning id", [org, v.name, JSON.stringify({ contract_alert_days: [...new Set(v.contract_alert_days as number[])].sort((a, b) => b - a) })]);
      if (!r.length) throw new HttpError(403, "Você não tem permissão para esta ação.");
    },
  },
  create_organization: { schema: z.object({ name: z.string().trim().min(2, "Informe o nome.").max(120) }), run: async (q, _o, v) => (await q("select create_organization($1) id", [v.name]))[0] },
  create_demo: { schema: z.any(), run: async (q) => (await q("select create_demo_organization() id"))[0] },
  delete_demo: {
    schema: z.any(),
    run: async (q, org, _v, after) => { const f = await q("select storage_path p from documents where organization_id = $1", [org]); await q("select delete_demo_organization($1)", [org]); after.push(...f.map((x) => () => dropFile(x.p))); },
  },
  remove_clients: {
    schema: z.object({ ids: z.array(z.uuid()).min(1).max(200), mode: z.enum(["archive", "delete"]) }),
    run: async (q, org, v, after) => {
      const l = (await q("update clients set deleted_at = coalesce(deleted_at, now()) where organization_id = $1 and id = any($2) returning id", [org, v.ids])).map((x) => x.id); if (l.length !== new Set(v.ids).size) throw new HttpError(404, "Algum cliente não existe mais ou você não tem permissão. Atualize a página.");
      if (v.mode === "delete") for (const id of l) {
        const opp = (await q("select id from opportunities where organization_id = $1 and (client_id = $2 or id in (select opportunity_id from journeys where client_id = $2))", [org, id])).map((x) => x.id);
        const [{ f }] = await q("select purge_client($1,$2) f", [org, id]); after.push(...(f as string[]).map((p) => () => dropFile(p))); if (opp.length) await q("delete from opportunities where organization_id = $1 and id = any($2)", [org, opp]);
      }
      await refresh(q, org); return { n: l.length, mode: v.mode };
    },
  },
  remove_journey: { schema: z.object({ id: z.uuid() }), run: async (q, org, v) => { const r = await q("delete from opportunities where organization_id = $1 and id = (select opportunity_id from journeys where id = $2 and organization_id = $1 and client_id is null) returning id", [org, v.id]); if (!r.length) throw new HttpError(404, "Não foi possível excluir. Atualize a página."); } },
  remove_contract: { schema: z.object({ id: z.uuid() }), run: async (q, org, v) => { await q("select remove_contract($1,$2)", [org, v.id]); await refresh(q, org); } },
  // O lançamento automático é cancelado, não apagado: apagado, ele seria gerado de novo no mesmo mês
  remove_transactions: { schema: z.object({ ids: z.array(z.uuid()).min(1).max(200) }), run: async (q, org, v) => { const a = await q("update financial_transactions set status = 'cancelado', paid_on = null, paid_amount = null, reconciled_at = null where organization_id = $1 and id = any($2) and auto_key is not null returning id", [org, v.ids]); const b = await q("delete from financial_transactions where organization_id = $1 and id = any($2) and auto_key is null returning id", [org, v.ids]); if (!a.length && !b.length) throw new HttpError(404, "Nada foi excluído. Atualize a página."); await refresh(q, org); return { n: a.length + b.length }; } },
  purge_client: {
    schema: z.object({ client_id: z.uuid(), confirm: z.string() }),
    run: async (q, org, v, after) => {
      const [c] = await q("select trade_name from clients where id = $1 and organization_id = $2", [v.client_id, org]);
      if (!c || c.trade_name !== v.confirm.trim()) throw new HttpError(422, "O nome digitado não confere.");
      const [{ f }] = await q("select purge_client($1,$2) f", [org, v.client_id]);
      after.push(...(f as string[]).map((p) => () => dropFile(p)));
    },
  },
  suggest_services: {
    schema: z.any(),
    run: async (q, org) => { for (const [name, category] of SUGGESTED_SERVICES) await q("insert into services(organization_id, name, category) values($1,$2,$3) on conflict do nothing", [org, name, category]); },
  },
};

export const POST = route(async ({ db, org, params, json }) => {
  const f = Object.hasOwn(fns, params.name) ? fns[params.name] : null;
  if (!f) throw new HttpError(404, "Ação não encontrada.");
  const v = f.schema.parse(await json());
  const after: (() => Promise<unknown>)[] = [];
  const out = await db((q) => f.run(q, org, v, after));
  if (params.name === "sync_meta") { await after[0](); return (out as any).result; }
  await Promise.allSettled(after.map((x) => x())); // arquivos só saem do disco depois do commit
  return out;
});
