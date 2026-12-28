import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { isWindow } from "../journey";
import { open } from "./crypto";
import { withSystem } from "./db";
import { HttpError } from "./http";
const tokenUrl = () => `${process.env.GOOGLE_BASE_URL ?? "https://oauth2.googleapis.com"}/token`; const cal = () => `${process.env.GOOGLE_BASE_URL ?? "https://www.googleapis.com"}/calendar/v3`;
export const redirectUri = () => `${new URL(process.env.APP_URL ?? "http://localhost:3000").origin}/api/google/callback`;
const mac = (v: string) => createHmac("sha256", process.env.BETTER_AUTH_SECRET + ":google").update(v).digest("base64url");
export const makeState = (org: string, uid: string) => { const v = `${org}.${uid}.${Date.now() + 900_000}`; return `${v}.${mac(v)}`; };
export function readState(s: string) { const i = s.lastIndexOf("."); const v = s.slice(0, i); const a = Buffer.from(mac(v)), b = Buffer.from(s.slice(i + 1)); const [org, uid, exp] = v.split("."); if (a.length !== b.length || !timingSafeEqual(a, b) || Number(exp) < Date.now()) throw new HttpError(400, "A autorização expirou. Tente conectar de novo."); return { org, uid }; }
export const consentUrl = (client: string, state: string) => `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({ client_id: client, redirect_uri: redirectUri(), response_type: "code", scope: "https://www.googleapis.com/auth/calendar.events", access_type: "offline", prompt: "consent", state })}`;
async function token(params: Record<string, string>) {
  const r = await fetch(tokenUrl(), { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(params), signal: AbortSignal.timeout(15_000) }).catch(() => { throw new HttpError(502, "O Google não respondeu. Tente novamente."); }); const j: any = await r.json().catch(() => ({}));
  if (!r.ok) throw new HttpError(422, j.error === "invalid_grant" ? "A autorização do Google venceu. Conecte a agenda de novo em Integrações." : `Google: ${j.error_description ?? j.error ?? r.status}`); return j;
}
export const exchange = (client_id: string, client_secret: string, code: string) => token({ client_id, client_secret, code, redirect_uri: redirectUri(), grant_type: "authorization_code" });
async function access(org: string) {
  const [i] = await withSystem((q) => q("select id, config, secret_enc, status from integrations where organization_id = $1 and provider = 'google_calendar'", [org])); if (!i) return null;
  const s = JSON.parse(open(i.secret_enc)); if (!s.refresh_token) return null;
  try { return (await token({ client_id: i.config.client_id, client_secret: s.client_secret, refresh_token: s.refresh_token, grant_type: "refresh_token" })).access_token as string; }
  catch (e) { await withSystem((q) => q("update integrations set status = 'erro', last_error = $2, last_checked_at = now() where id = $1", [i.id, (e as Error).message.slice(0, 300)])); throw e; }
}
async function call(tk: string, path: string, init: RequestInit = {}) {
  const r = await fetch(cal() + path, { ...init, headers: { authorization: `Bearer ${tk}`, ...(init.body ? { "content-type": "application/json" } : {}) }, signal: AbortSignal.timeout(15_000) }).catch(() => { throw new HttpError(502, "O Google não respondeu. Tente novamente."); });
  if (r.status === 204) return null; const j: any = await r.json().catch(() => ({})); if (!r.ok) throw new HttpError(422, `Google Agenda: ${j.error?.message ?? r.status}`); return j;
}
export type GEvent = { id: string; title: string; start: number; end: number; allDay: boolean; free: boolean; open: boolean; url: string | null };
/** Eventos da agenda principal. open = bloco "Disponível"; free = não ocupa. null = Google não conectado. */
export async function googleEvents(org: string, from: number, to: number) {
  const tk = await access(org); if (!tk) return null; const out: GEvent[] = []; let page = "";
  do {
    const j = await call(tk, `/calendars/primary/events?${new URLSearchParams({ singleEvents: "true", maxResults: "250", timeMin: new Date(from).toISOString(), timeMax: new Date(to).toISOString(), ...(page && { pageToken: page }) })}`);
    for (const e of j.items ?? []) { if (e.status === "cancelled" || e.attendees?.some((a: any) => a.self && a.responseStatus === "declined")) continue; const at = (x: any) => Date.parse(x?.dateTime ?? `${x?.date}T00:00:00-03:00`); out.push({ id: e.id, title: e.summary ?? "Sem título", start: at(e.start), end: at(e.end), allDay: Boolean(e.start?.date), free: e.transparency === "transparent" || ["workingLocation", "birthday"].includes(e.eventType), open: isWindow(e.summary ?? ""), url: e.htmlLink ?? null }); }
    page = j.nextPageToken ?? "";
  } while (page && out.length < 2000); return out;
}
/** Cria ou remarca o evento, com Google Meet, e convida o cliente por e-mail. */
export async function googleEvent(org: string, o: { id?: string | null; title: string; description: string; start: string; minutes: number; guest?: string | null; key: string }) {
  const tk = await access(org); if (!tk) return null; const when = { start: { dateTime: o.start, timeZone: "America/Sao_Paulo" }, end: { dateTime: new Date(Date.parse(o.start) + o.minutes * 60_000).toISOString(), timeZone: "America/Sao_Paulo" } };
  const e = o.id ? await call(tk, `/calendars/primary/events/${encodeURIComponent(o.id)}?sendUpdates=all`, { method: "PATCH", body: JSON.stringify(when) })
    : await call(tk, "/calendars/primary/events?conferenceDataVersion=1&sendUpdates=all", { method: "POST", body: JSON.stringify({ summary: o.title, description: o.description, ...when, ...(o.guest && { attendees: [{ email: o.guest }] }), conferenceData: { createRequest: { requestId: o.key, conferenceSolutionKey: { type: "hangoutsMeet" } } } }) });
  return { id: e.id as string, url: (e.hangoutLink ?? null) as string | null };
}
