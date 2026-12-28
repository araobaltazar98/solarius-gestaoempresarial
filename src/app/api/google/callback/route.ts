import { getSession } from "@/lib/server/auth";
import { open, seal } from "@/lib/server/crypto";
import { withSystem } from "@/lib/server/db";
import { exchange, readState } from "@/lib/server/google";
import { HttpError } from "@/lib/server/http";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const u = new URL(req.url); const back = (m: string) => Response.redirect(`${new URL(process.env.APP_URL ?? u.origin).origin}/integracoes?google=${encodeURIComponent(m)}`, 302);
  try {
    if (u.searchParams.get("error")) throw new HttpError(400, "A autorização foi cancelada no Google."); const { org, uid } = readState(u.searchParams.get("state") ?? ""); const s = await getSession(req.headers); if (s?.user.id !== uid) throw new HttpError(403, "Entre com a mesma conta e tente de novo.");
    const [i] = await withSystem((q) => q("select id, config, secret_enc from integrations where organization_id = $1 and provider = 'google_calendar'", [org])); if (!i) throw new HttpError(404, "Comece a conexão novamente.");
    const { client_secret } = JSON.parse(open(i.secret_enc)); const t = await exchange(i.config.client_id, client_secret, u.searchParams.get("code") ?? ""); if (!t.refresh_token) throw new HttpError(422, "O Google não liberou o acesso contínuo. Tente de novo."); if (!String(t.scope ?? "calendar.events").includes("calendar.events")) throw new HttpError(422, "Marque a permissão da agenda na tela do Google.");
    await withSystem((q) => q("update integrations set secret_enc = $2, status = 'conectado', last_error = null, last_checked_at = now() where id = $1", [i.id, seal(JSON.stringify({ client_secret, refresh_token: t.refresh_token }))])); return back("ok");
  } catch (e) { return back((e as Error).message); }
}
