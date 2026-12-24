import "server-only";
import { schemas, type Resource } from "../domain";
import { HttpError, isUuid } from "./http";
import type { Q } from "./db";

type Def = { from: string; select: string; order: string; filters?: string[]; where?: string; ops?: string };
// t = tabela principal. ops: c(riar) u(pdate) d(elete). Toda consulta passa por RLS.
const owner = "left join profiles p on p.id = t.owner_id";
const DEFS: Record<Resource | "contract_versions" | "audit_logs" | "documents", Def> = {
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
  documents: { from: "documents t left join clients c on c.id = t.client_id left join profiles p on p.id = t.created_by", select: "t.id, t.client_id, t.contract_id, t.meeting_id, t.task_id, t.name, t.category, t.mime_type, t.size_bytes, t.created_at, c.trade_name client_name, p.name author", order: "t.created_at desc", filters: ["client_id", "contract_id", "meeting_id", "task_id", "category"], where: "t.category <> 'logo'" },
  saved_filters: { from: "saved_filters t", select: "t.*", order: "t.name", filters: ["module"], ops: "cd" },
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
export async function create(q: Q, org: string, name: string, body: unknown) {
  def(name, "c");
  const v = { organization_id: org, ...(schemas[name as Resource].parse(body) as object) } as Record<string, unknown>;
  const cols = Object.keys(v).filter((k) => v[k] !== undefined);
  const [row] = await q(`insert into ${name}(${cols.join(",")}) values(${cols.map((_, i) => "$" + (i + 1)).join(",")}) returning id`, cols.map((c) => v[c]));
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
  const rows = await q(`update ${name} set ${cols.map((c, i) => `${c} = $${i + 3}`).join(", ")} where organization_id = $1 and id = $2 returning id`, [org, id, ...cols.map((c) => v[c])]);
  if (!rows.length) throw missing();
  return rows[0];
}
export async function remove(q: Q, org: string, name: string, id: string) {
  def(name, "d");
  if (!isUuid(id)) throw missing();
  const rows = await q(`delete from ${name} where organization_id = $1 and id = $2 returning id`, [org, id]);
  if (!rows.length) throw missing();
}
