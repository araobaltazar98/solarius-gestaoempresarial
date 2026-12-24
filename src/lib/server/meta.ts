import "server-only";
import { withSystem } from "./db";
import { open } from "./crypto";
import { HttpError } from "./http";

const base = () => `${process.env.META_BASE_URL ?? "https://graph.facebook.com"}/${process.env.META_API_VERSION ?? "v24.0"}`;
async function graph(url: string, token: string) {
  const r = await fetch(url, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(30_000) }).catch(() => { throw new HttpError(502, "A Meta não respondeu. Tente novamente."); });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new HttpError(422, `Meta: ${j.error?.message ?? "erro " + r.status}`);
  return j;
}
export async function testMeta(token: string) {
  const j = await graph(`${base()}/me/adaccounts?fields=account_id,name&limit=100`, token);
  return { accounts: (j.data ?? []).map((a: any) => ({ id: a.account_id, name: a.name })) };
}
const DAY = 86_400_000;
/** Importa os últimos dias por campanha. Só atualiza métricas de mídia: agendamentos, vendas e receita lançados à mão são preservados. */
export async function syncMeta(org: string, days = 7) {
  const [i] = await withSystem((q) => q("select id, secret_enc, config from integrations where organization_id = $1 and provider = 'meta_ads'", [org]));
  if (!i) throw new HttpError(409, "Conecte a Meta Ads primeiro.");
  const accounts = await withSystem((q) => q("select a.client_id, regexp_replace(a.external_id, '^act_', '') id from client_assets a join clients c on c.id = a.client_id where a.organization_id = $1 and a.asset_type = 'meta_ad_account' and a.external_id ~ '^(act_)?[0-9]+$' and c.deleted_at is null", [org]));
  const d = (n: number) => new Date(Date.now() - 3 * 3_600_000 - n * DAY).toISOString().slice(0, 10); let rows = 0; const errors: string[] = [];
  const lead = i.config.lead_action ?? "lead";
  for (const a of accounts) {
    try {
      let url: string | undefined = `${base()}/act_${a.id}/insights?${new URLSearchParams({ level: "campaign", time_increment: "1", limit: "500", fields: "campaign_name,spend,impressions,reach,clicks,actions", time_range: JSON.stringify({ since: d(days), until: d(0) }) })}`;
      for (let page = 0; url && page < 40; page++) {
        const j: any = await graph(url, open(i.secret_enc)); const data = (j.data ?? []) as any[];
        await withSystem(async (q) => { for (const r of data) {
          await q(`insert into performance_metrics(organization_id, client_id, day, platform, campaign, investment, impressions, reach, clicks, leads, source, attribution) values($1,$2,$3,'meta',$4,$5,$6,$7,$8,$9,'meta','Padrão da conta')
            on conflict (client_id, day, platform, campaign) do update set investment = excluded.investment, impressions = excluded.impressions, reach = excluded.reach, clicks = excluded.clicks, leads = excluded.leads, source = 'meta', attribution = excluded.attribution`,
            [org, a.client_id, r.date_start, String(r.campaign_name ?? "").slice(0, 200), Number(r.spend ?? 0), r.impressions ?? null, r.reach ?? null, r.clicks ?? null, Number(r.actions?.find((x: any) => x.action_type === lead)?.value ?? 0)]); rows++; } });
        const next: string | undefined = j.paging?.next; url = next && next.startsWith(new URL(base()).origin) ? next : undefined;
      }
    } catch (e) { errors.push(`${a.id}: ${(e as Error).message}`); }
  }
  await withSystem((q) => q("update integrations set last_checked_at = now(), status = $2, last_error = $3 where id = $1", [i.id, errors.length ? "erro" : "conectado", errors.join(" | ").slice(0, 500) || null]));
  return { accounts: accounts.length, rows, errors };
}
