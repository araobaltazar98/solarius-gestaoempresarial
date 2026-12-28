import "server-only";
import { schemas, type Resource } from "../domain";
import { HttpError, isUuid } from "./http";
import type { Q } from "./db";

type Def = { range?: string; from: string; select: string; order: string; filters?: string[]; where?: string; ops?: string };
// t = tabela principal. ops: c(riar) u(pdate) d(elete). Toda consulta passa por RLS.
const owner = "left join profiles p on p.id = t.owner_id";
const DEFS: Record<Resource | "contract_versions" | "audit_logs" | "documents" | "health" | "health_scores" | "alerts" | "notifications" | "integrations" | "api_tokens" | "webhooks" | "webhook_deliveries" | "automation_runs" | "ai_conversations" | "meeting_summaries" | "journeys", Def> = {
  clients: { from: `clients t ${owner} left join lateral (select sum(k.monthly_amount) fee, min(k.start_date) since from contracts_view k where k.client_id = t.id and k.status = 'ativo' and k.effective_status <> 'vencido') k on true`, select: "t.*, p.name owner_name, k.fee monthly_fee", order: "t.trade_name", filters: ["status", "niche", "owner_id"], ops: "cu" },
  client_contacts: { from: "client_contacts t", select: "t.*", order: "t.is_decision_maker desc, t.name", filters: ["client_id"], ops: "cud" },
  client_business_metrics: { from: "client_business_metrics t", select: "t.*", order: "t.month desc", filters: ["client_id"], ops: "cud" },
  client_assets: { from: "client_assets t", select: "t.*", order: "t.asset_type, t.name", filters: ["client_id"], ops: "cud" },
  client_events: { from: "client_events t left join profiles p on p.id = t.created_by", select: "t.*, p.name author", order: "t.occurred_at desc, t.created_at desc", filters: ["client_id", "kind"], ops: "cd" },
  services: { from: `services t ${owner}`, select: "t.*, p.name owner_name", order: "t.name", filters: ["status"], ops: "cud" },
  contracts: { from: "contracts_view t", select: "t.*", order: "t.created_at desc", filters: ["client_id", "status", "effective_status"], ops: "cud" },
  contract_versions: { from: "contract_versions t left join profiles p on p.id = t.created_by", select: "t.*, p.name author", order: "t.version_no desc", filters: ["contract_id"] },
  contract_services: { from: "contract_services t join services s on s.id = t.service_id", select: "t.*, s.name service_name, s.reference_price", order: "s.name", filters: ["contract_id"], ops: "cud" },
  onboarding_templates: { from: "onboarding_templates t", select: "t.*, (select count(*) from onboarding_steps s where s.template_id = t.id) steps", order: "t.name", ops: "cud" },
  onboarding_steps: { from: "onboarding_steps t", select: "t.*", order: "t.stage_position, t.position, t.created_at", filters: ["template_id"], ops: "cud" },
  onboarding_instances: { from: "onboarding_view t", select: "t.*", order: "(t.status = 'em_andamento') desc, t.started_on desc", filters: ["client_id", "status"], ops: "u" },
  onboarding_tasks: { from: "onboarding_tasks t left join profiles p on p.id = t.assignee_id", select: "t.*, p.name assignee_name, (select count(*) from task_comments c where c.task_id = t.id) comments", order: "t.stage_position, t.position, t.created_at", filters: ["instance_id"], ops: "cud" },
  task_comments: { from: "task_comments t left join profiles p on p.id = t.created_by", select: "t.*, p.name author", order: "t.created_at", filters: ["task_id"], ops: "cd" },
  meetings: { from: `meetings t join clients c on c.id = t.client_id ${owner}`, select: "t.*, c.trade_name client_name, p.name owner_name, (select count(*) from meeting_transcripts x where x.meeting_id = t.id) transcripts", order: "t.starts_at desc", filters: ["client_id", "status"], ops: "cud" },
  meeting_transcripts: { from: "meeting_transcripts t left join profiles p on p.id = t.created_by", select: "t.*, p.name author", order: "t.created_at desc", filters: ["meeting_id"], ops: "cd" },
  documents: { from: "documents t left join clients c on c.id = t.client_id left join profiles p on p.id = t.created_by", select: "t.id, t.client_id, t.contract_id, t.meeting_id, t.task_id, t.work_task_id, t.transaction_id, t.shared_with_client, t.name, t.category, t.mime_type, t.size_bytes, t.created_at, c.trade_name client_name, p.name author", order: "t.created_at desc", filters: ["client_id", "contract_id", "meeting_id", "task_id", "work_task_id", "transaction_id", "category"], where: "t.category <> 'logo'" },
  saved_filters: { from: "saved_filters t", select: "t.*", order: "t.name", filters: ["module"], ops: "cd" },
  cost_centers: { from: "cost_centers t", select: "t.*", order: "t.name", ops: "cud" },
  financial_categories: { from: "financial_categories t", select: "t.*", order: "t.kind desc, t.name", ops: "cud" },
  financial_transactions: { from: "transactions_view t", select: "t.*, (select coalesce(sum(pct), 0) from cost_allocations a where a.transaction_id = t.id) allocated", order: "t.due_on, t.created_at", filters: ["client_id", "contract_id", "kind", "status"], range: "due_on", ops: "cud" },
  recurring_transactions: { from: "recurring_transactions t join financial_categories g on g.id = t.category_id left join clients c on c.id = t.client_id", select: "t.*, g.name category_name, c.trade_name client_name", order: "t.description", ops: "cud" },
  cost_allocations: { from: "cost_allocations t join clients c on c.id = t.client_id", select: "t.*, c.trade_name client_name", order: "c.trade_name", filters: ["transaction_id"], ops: "cud" },
  member_costs: { from: "member_costs t", select: "t.*", order: "t.updated_at", ops: "cud" },
  projects: { from: `projects t ${owner} left join clients c on c.id = t.client_id`, select: "t.*, p.name owner_name, c.trade_name client_name, (select count(*) from tasks k where k.project_id = t.id and k.status <> 'cancelada') tasks, (select count(*) from tasks k where k.project_id = t.id and k.status = 'concluida') done, (select coalesce(sum(minutes), 0) from time_entries e where e.project_id = t.id) minutes", order: "(t.status = 'ativo') desc, t.due_on nulls last, t.name", filters: ["client_id", "status"], ops: "cud" },
  tasks: { from: "tasks t left join profiles p on p.id = t.assignee_id left join profiles ap on ap.id = t.approved_by left join clients c on c.id = t.client_id left join projects j on j.id = t.project_id", select: "t.*, p.name assignee_name, ap.name approver_name, c.trade_name client_name, j.name project_name, (select count(*) from work_comments x where x.task_id = t.id) comments, (select coalesce(sum(minutes), 0) from time_entries e where e.task_id = t.id) minutes, (select count(*) from tasks s where s.parent_id = t.id) subtasks, (select count(*) from tasks s where s.parent_id = t.id and s.status = 'concluida') subtasks_done", order: "t.due_on nulls last, t.created_at", filters: ["client_id", "project_id", "parent_id", "assignee_id", "status"], ops: "cud" },
  work_comments: { from: "work_comments t left join profiles p on p.id = t.created_by", select: "t.*, p.name author", order: "t.created_at", filters: ["task_id"], ops: "cd" },
  time_entries: { from: "time_entries t left join profiles p on p.id = t.user_id left join clients c on c.id = t.client_id left join projects j on j.id = t.project_id left join tasks k on k.id = t.task_id left join services s on s.id = t.service_id", select: "t.*, p.name user_name, c.trade_name client_name, j.name project_name, k.title task_title, s.name service_name", order: "t.worked_on desc, t.created_at desc", filters: ["client_id", "project_id", "task_id", "user_id"], range: "worked_on", ops: "cud" },
  pipeline_stages: { from: "pipeline_stages t", select: "t.*", order: "(t.kind <> 'aberto'), t.position, t.created_at", ops: "cud" },
  opportunities: { from: `opportunities t ${owner} join pipeline_stages s on s.id = t.stage_id`, select: "t.*, p.name owner_name, s.name stage_name, s.kind stage_kind, (select count(*) from proposals x where x.opportunity_id = t.id) proposals", order: "t.next_action_on nulls last, t.created_at desc", filters: ["stage_id", "owner_id"], ops: "cud" },
  proposals: { from: "proposals t join opportunities o on o.id = t.opportunity_id", select: "t.*, o.company, o.decision_maker", order: "t.created_at desc", filters: ["opportunity_id", "status"], ops: "cud" },
  media_budgets: { from: "media_budgets t join clients c on c.id = t.client_id", select: "t.*, c.trade_name client_name", order: "t.month desc, t.platform", filters: ["client_id"], range: "month", ops: "cud" },
  performance_metrics: { from: "performance_metrics t join clients c on c.id = t.client_id", select: "t.*, c.trade_name client_name", order: "t.day desc, t.platform, t.campaign", filters: ["client_id", "platform", "source"], range: "day", ops: "cud" },
  performance_targets: { from: "performance_targets t", select: "t.*", order: "t.metric", filters: ["client_id"], ops: "cud" },
  satisfaction_surveys: { from: "satisfaction_surveys t join clients c on c.id = t.client_id", select: "t.id, t.client_id, t.kind, t.score, t.comment, t.respondent, t.status, t.expires_at, t.answered_at, t.created_at, c.trade_name client_name, case when t.status = 'enviada' then t.token end token", order: "coalesce(t.answered_at, t.created_at) desc", filters: ["client_id", "status"], ops: "cd" },
  health_assessments: { from: "health_assessments t left join profiles p on p.id = t.created_by", select: "t.*, p.name author", order: "t.created_at desc", filters: ["client_id"], ops: "cd" },
  health: { from: "health_view t left join profiles p on p.id = t.owner_id", select: "t.*, p.name owner_name", order: "t.score nulls last, t.trade_name" },
  health_scores: { from: "health_scores t", select: "t.*", order: "t.day", filters: ["client_id"] },
  retention_plans: { from: `retention_plans t ${owner} join clients c on c.id = t.client_id`, select: "t.*, p.name owner_name, c.trade_name client_name", order: "(t.status = 'aberto') desc, t.due_on nulls last", filters: ["client_id", "status"], ops: "cud" },
  alerts: { from: "alerts t", select: "t.*", order: "(t.severity = 'critico') desc, t.created_at desc", filters: ["status", "kind", "client_id"] },
  notifications: { from: "notifications t", select: "t.*", order: "t.created_at desc" },
  journeys: { from: "journeys t left join opportunities o on o.id = t.opportunity_id left join pipeline_stages s on s.id = o.stage_id left join clients c on c.id = t.client_id left join proposals p on p.id = t.proposal_id left join meetings m on m.id = t.meeting_id left join contracts k on k.id = t.contract_id",
    select: "t.id, t.token, t.opportunity_id, t.client_id, t.briefing, t.briefing_at, t.proposal_id, t.proposal_viewed_at, t.proposal_answer, t.proposal_answer_at, t.question, t.lost_detail, t.contract_data, t.data_at, t.contract_id, t.contract_document_id, t.contract_text, t.contract_status, t.sign_provider, t.sign_link, t.sign_email, t.sent_at, t.signed_at, t.owner_signed_at, t.meeting_id, t.google_event_id, t.live_at, t.created_at, t.updated_at, coalesce(c.trade_name, o.company) company, o.decision_maker, o.phone, o.email, o.lost_reason, o.closed_on, s.kind stage_kind, p.status proposal_status, p.title proposal_title, p.items, p.intro, p.terms, p.valid_until, p.monthly_total, p.one_time_total, p.sent_on, m.starts_at meeting_at, m.status meeting_status, m.meeting_url, k.number contract_number", order: "t.updated_at desc", filters: ["client_id", "opportunity_id"], ops: "" },
  integrations: { from: "integrations t", select: "t.id, t.provider, t.status, t.config, t.last_checked_at, t.last_error, t.updated_at", order: "t.provider", ops: "d" },
  api_tokens: { from: "api_tokens t left join profiles p on p.id = t.created_by", select: "t.id, t.name, t.hint, t.scopes, t.last_used_at, t.revoked_at, t.created_at, p.name author", order: "t.created_at desc", ops: "d" },
  webhooks: { from: "webhooks t", select: "t.id, t.name, t.url, t.events, t.is_active, t.created_at", order: "t.created_at desc", ops: "d" },
  webhook_deliveries: { from: "webhook_deliveries t", select: "t.id, t.webhook_id, t.event, t.status, t.attempts, t.response_code, t.error, t.created_at", order: "t.created_at desc", filters: ["webhook_id"] },
  automations: { from: "automations t", select: "t.*, (select count(*) from automation_runs r where r.automation_id = t.id and r.status = 'ok') runs, (select max(created_at) from automation_runs r where r.automation_id = t.id) last_run", order: "t.name", ops: "cud" },
  automation_runs: { from: "automation_runs t join automations a on a.id = t.automation_id", select: "t.*, a.name automation", order: "t.created_at desc", filters: ["automation_id"] },
  portal_access: { from: "portal_access t join clients c on c.id = t.client_id", select: "t.*, c.trade_name client_name", order: "c.trade_name", filters: ["user_id"], ops: "cd" },
  ai_conversations: { from: "ai_conversations t", select: "t.*", order: "t.updated_at desc", ops: "d" },
  meeting_summaries: { from: "meeting_summaries t", select: "t.*", order: "t.created_at desc", filters: ["meeting_id"], ops: "d" },
  audit_logs: { from: "audit_logs t left join profiles p on p.id = t.actor_id", select: "t.*, p.name actor", order: "t.created_at desc, t.id desc", filters: ["entity", "action", "actor_id"] },
};
type Name = keyof typeof DEFS;
const def = (n: string, op?: string): Def => {
  const d = Object.hasOwn(DEFS, n) ? DEFS[n as Name] : undefined;
  if (!d || (op && !d.ops?.includes(op))) throw new HttpError(404, "Recurso não encontrado.");
  return d;
};
const missing = () => new HttpError(404, "Registro não encontrado ou sem permissão.");

export async function list(q: Q, org: string, name: string, sp: URLSearchParams) {
  const d = def(name);
  const params: unknown[] = [org];
  const where = ["t.organization_id = $1"];
  if (d.where) where.push(d.where);
  if (name === "clients") where.push(sp.get("archived") === "1" ? "t.deleted_at is not null" : "t.deleted_at is null");
  for (const f of d.filters ?? []) {
    const v = sp.get(f);
    if (!v) continue;
    if (f.endsWith("_id") && !isUuid(v)) throw new HttpError(422, "Filtro inválido.");
    params.push(v); where.push(`t.${f} = $${params.length}`);
  }
  if (d.range) for (const [k, op] of [["from", ">="], ["to", "<="]] as const) {
    const v = sp.get(k); if (!v) continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new HttpError(422, "Período inválido.");
    params.push(v); where.push(`t.${d.range} ${op} $${params.length}`);
  }
  const limit = Math.min(Math.max(Number(sp.get("limit")) || 5000, 1), 5000);
  const offset = Math.max(Number(sp.get("offset")) || 0, 0);
  return q(`select ${d.select} from ${d.from} where ${where.join(" and ")} order by ${d.order} limit ${Math.floor(limit)} offset ${Math.floor(offset)}`, params);
}
export async function get(q: Q, org: string, name: string, id: string) {
  const d = def(name);
  if (!isUuid(id)) throw missing();
  const [row] = await q(`select ${d.select} from ${d.from} where t.organization_id = $1 and t.id = $2`, [org, id]);
  if (!row) throw missing();
  return row;
}
const JSON_COLS = new Set(["items", "conditions"]);
const param = (c: string, v: unknown) => (JSON_COLS.has(c) ? JSON.stringify(v) : v);
export async function create(q: Q, org: string, name: string, body: unknown) {
  def(name, "c");
  const v = { organization_id: org, ...(schemas[name as Resource].parse(body) as object) } as Record<string, unknown>;
  const cols = Object.keys(v).filter((k) => v[k] !== undefined);
  const [row] = await q(`insert into ${name}(${cols.join(",")}) values(${cols.map((_, i) => "$" + (i + 1)).join(",")}) returning id`, cols.map((c) => param(c, v[c])));
  return row;
}
export async function update(q: Q, org: string, name: string, id: string, body: any) {
  def(name, "u");
  if (!isUuid(id) || typeof body !== "object" || !body) throw missing();
  const parsed = (schemas[name as Resource] as any).partial().parse(body);
  const v = Object.fromEntries(Object.entries(parsed).filter(([k, x]) => k in body && x !== undefined)) as Record<string, unknown>;
  // Campos transitórios da versão: nunca reaproveitar os da edição anterior.
  if (name === "contracts") for (const k of ["change_effective_on", "change_kind", "change_note"]) v[k] ??= null;
  const cols = Object.keys(v);
  if (!cols.length) throw new HttpError(422, "Nada para salvar.");
  const rows = await q(`update ${name} set ${cols.map((c, i) => `${c} = $${i + 3}`).join(", ")} where organization_id = $1 and id = $2 returning id`, [org, id, ...cols.map((c) => param(c, v[c]))]);
  if (!rows.length) throw missing();
  return rows[0];
}
export async function remove(q: Q, org: string, name: string, id: string) {
  def(name, "d");
  if (!isUuid(id)) throw missing();
  const rows = await q(`delete from ${name} where organization_id = $1 and id = $2 returning id`, [org, id]);
  if (!rows.length) throw missing();
}
