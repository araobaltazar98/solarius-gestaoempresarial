import { googleEvents } from "@/lib/server/google";
import { HttpError, route } from "@/lib/server/http";
import { previewSlots } from "@/lib/server/journey";
export const dynamic = "force-dynamic";
/** Compromissos do Google para a tela Agenda e quantos horários os clientes enxergam. Só para quem cuida das integrações. */
export const GET = route(async ({ db, org, req }) => {
  const settings = await db(async (q) => { if (!(await q("select app.has_perm($1,'integrations.manage') ok", [org]))[0].ok) throw new HttpError(403, "Você não tem permissão para esta ação."); return (await q("select settings from organizations where id = $1", [org]))[0].settings; });
  const sp = new URL(req.url).searchParams; if (sp.has("free")) return previewSlots(org, settings);
  const from = Date.parse(`${sp.get("from")}T00:00:00-03:00`), to = Date.parse(`${sp.get("to")}T23:59:59-03:00`); if (!(to > from) || to - from > 100 * 864e5) throw new HttpError(422, "Período inválido.");
  const l = await googleEvents(org, from, to); if (!l) return { connected: false, events: [] };
  const own = new Set((await db((q) => q("select google_event_id id from journeys where organization_id = $1 and google_event_id is not null", [org]))).map((x) => x.id));
  return { connected: true, events: l.filter((e) => !own.has(e.id)) };
});
