import { HttpError, isUuid, route } from "@/lib/server/http";
import { get } from "@/lib/server/resources";
export const dynamic = "force-dynamic";
/** Exportação completa dos dados do cliente (LGPD). Só inclui o que o usuário pode ver. */
export const GET = route(async ({ db, org, params }) => {
  if (!isUuid(params.id)) throw new HttpError(404, "Cliente não encontrado.");
  return db(async (q) => {
    const by = (t: string) => q(`select * from ${t} where organization_id = $1 and client_id = $2`, [org, params.id]);
    const child = (t: string, fk: string, parent: string) => q(`select x.* from ${t} x join ${parent} p on p.id = x.${fk} where x.organization_id = $1 and p.client_id = $2`, [org, params.id]);
    return {
      exportado_em: new Date().toISOString(), cliente: await get(q, org, "clients", params.id), contatos: await by("client_contacts"), metricas: await by("client_business_metrics"), ativos_digitais: await by("client_assets"),
      contratos: await by("contracts"), contratos_versoes: await child("contract_versions", "contract_id", "contracts"), onboardings: await by("onboarding_instances"), onboarding_tarefas: await child("onboarding_tasks", "instance_id", "onboarding_instances"),
      reunioes: await by("meetings"), transcricoes: await child("meeting_transcripts", "meeting_id", "meetings"), documentos: await q("select id, name, category, mime_type, size_bytes, created_at from documents where organization_id = $1 and client_id = $2", [org, params.id]), historico: await by("client_events"),
    };
  });
});
