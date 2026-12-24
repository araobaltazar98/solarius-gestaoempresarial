import "server-only";
import type { Q } from "./db";
const F = ["investment", "impressions", "reach", "clicks", "leads", "qualified_leads", "appointments", "attendances", "sales", "revenue"];
/** Grava por cliente+dia+plataforma+campanha. Repetir atualiza a linha; campos não enviados são preservados. */
export async function upsertPerformance(q: Q, org: string, rows: any[], source: "csv" | "api") {
  let created = 0;
  for (const r of rows) {
    const f = F.filter((k) => r[k] !== undefined && r[k] !== null);
    const [x] = await q(`insert into performance_metrics(organization_id, client_id, day, platform, campaign, source, attribution${f.map((k) => "," + k).join("")}) values($1,$2,$3,$4,$5,$6,$7${f.map((_, i) => ",$" + (i + 8)).join("")})
      on conflict (client_id, day, platform, campaign) do update set source = excluded.source, attribution = coalesce(excluded.attribution, performance_metrics.attribution)${f.map((k) => `, ${k} = excluded.${k}`).join("")} returning (xmax = 0) created`, [org, r.client_id, r.day, r.platform, r.campaign ?? "", source, r.attribution ?? null, ...f.map((k) => r[k])]);
    if (x.created) created++;
  }
  return { created, updated: rows.length - created };
}
