import "server-only";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { getSession } from "./auth";
import { withUser, type Q } from "./db";

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

const constraints: Record<string, string> = {
  clients_tax_uq: "Já existe um cliente com este CNPJ/CPF.",
  clients_tax_id_check: "CNPJ/CPF inválido.",
  services_name_uq: "Já existe um serviço com este nome.",
  one_decision_maker: "Este cliente já tem um decisor principal.",
  one_open_onboarding: "Este cliente já tem um onboarding em andamento.",
  contracts_organization_id_number_key: "Já existe um contrato com este número.",
  client_business_metrics_client_id_month_key: "Já existe um registro para este mês.",
  contract_services_contract_id_service_id_key: "Este serviço já está no contrato.",
  contract_services_organization_id_service_id_fkey: "Este serviço está vinculado a contratos. Marque-o como inativo em vez de excluir.",
  organization_members_organization_id_user_id_key: "Esta pessoa já faz parte da equipe.",
  financial_categories_organization_id_kind_name_key: "Já existe uma categoria com este nome.", cost_centers_organization_id_name_key: "Já existe um centro de custo com este nome.",
  financial_transactions_organization_id_category_id_fkey: "Esta categoria tem lançamentos. Marque-a como inativa em vez de excluir.", recurring_transactions_organization_id_category_id_fkey: "Esta categoria é usada em recorrências. Marque-a como inativa.",
  opportunities_organization_id_stage_id_fkey: "Há oportunidades neste estágio. Mova-as antes de excluir.", performance_metrics_client_id_day_platform_campaign_key: "Já existe um lançamento para este cliente, dia, plataforma e campanha.",
  performance_targets_client_id_metric_key: "Este indicador já tem meta.", media_budgets_client_id_month_platform_key: "Já existe verba planejada para este mês e plataforma.", cost_allocations_transaction_id_client_id_key: "Este cliente já está no rateio.",
  financial_categories_check: "O grupo do DRE não combina com o tipo da categoria.", tasks_check1: "Tarefas que se repetem precisam de prazo.", portal_access_organization_id_user_id_client_id_key: "Esta pessoa já acessa este cliente.",
  saved_filters_organization_id_user_id_module_name_key: "Já existe um filtro com este nome.",
};

export function toResponse(e: unknown) {
  if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
  if (e instanceof ZodError) {
    return NextResponse.json({ error: e.issues[0]?.message ?? "Dados inválidos.", fields: Object.fromEntries(e.issues.map((i) => [i.path.join("."), i.message])) }, { status: 422 });
  }
  const p = e as { code?: string; constraint?: string; message?: string };
  const known = p.constraint && constraints[p.constraint];
  if (known) return NextResponse.json({ error: known }, { status: 409 });
  if (p.code === "42501") return NextResponse.json({ error: p.message?.includes("row-level security") || p.message?.includes("permission denied") ? "Você não tem permissão para esta ação." : p.message }, { status: 403 });
  if (p.code === "23514" && !p.constraint) return NextResponse.json({ error: p.message }, { status: 409 });
  if (p.code === "23514") return NextResponse.json({ error: "Valores incoerentes. Confira datas, percentuais e valores." }, { status: 422 });
  if (p.code === "23505") return NextResponse.json({ error: "Já existe um registro igual." }, { status: 409 });
  if (p.code === "23503") return NextResponse.json({ error: "Registro relacionado não encontrado ou em uso." }, { status: 409 });
  if (p.code?.startsWith("22")) return NextResponse.json({ error: "Valor em formato inválido." }, { status: 422 });
  console.error(e);
  return NextResponse.json({ error: "Erro inesperado. Tente novamente." }, { status: 500 });
}

export type Ctx = { req: Request; userId: string; user: { id: string; name: string; email: string }; org: string; params: any; db: <T>(fn: (q: Q) => Promise<T>) => Promise<T>; json: () => Promise<any> };

export function assertOrigin(req: Request) {
  if (["GET", "HEAD"].includes(req.method)) return;
  const origin = req.headers.get("origin");
  if (!origin || origin !== new URL(process.env.APP_URL ?? "http://localhost:3000").origin) throw new HttpError(403, "Origem não autorizada.");
}

/** Envolve as rotas: exige sessão, origem válida e (por padrão) empresa selecionada. A autorização final é do RLS. */
export function route(fn: (c: Ctx) => Promise<unknown>, opts: { org?: boolean } = {}) {
  return async (req: Request, next: { params: Promise<any> }) => {
    try {
      assertOrigin(req);
      const s = await getSession(req.headers);
      if (!s) throw new HttpError(401, "Sessão expirada. Entre novamente.");
      const org = req.headers.get("x-org-id") ?? "";
      if (opts.org !== false && !isUuid(org)) throw new HttpError(400, "Selecione uma empresa.");
      const out = await fn({
        req, userId: s.user.id, user: s.user, org, params: await next.params,
        db: (f) => withUser(s.user.id, f),
        json: async () => { try { return await req.json(); } catch { throw new HttpError(400, "Corpo da requisição inválido."); } },
      });
      if (out instanceof Response) return out;
      return NextResponse.json(out ?? { ok: true }, { headers: { "Cache-Control": "no-store" } });
    } catch (e) { return toResponse(e); }
  };
}
