import { schemas } from "@/lib/domain";
import { v1 } from "@/lib/server/api-v1";
import { withSystem } from "@/lib/server/db";
export const dynamic = "force-dynamic";
const s = schemas.opportunities.pick({ company: true, decision_maker: true, phone: true, email: true, niche: true, source: true, monthly_value: true, media_budget: true, notes: true });
export const POST = v1("leads:write", async ({ org, json }) => {
  const v = s.parse(await json()); const k = Object.keys(v).filter((x) => (v as any)[x] != null);
  return withSystem(async (q) => (await q(`insert into opportunities(organization_id, stage_id, ${k.join(",")}) values($1, (select id from pipeline_stages where organization_id = $1 and kind = 'aberto' order by position limit 1), ${k.map((_, i) => "$" + (i + 2)).join(",")}) returning id`, [org, ...k.map((x) => (v as any)[x])]))[0]);
});
