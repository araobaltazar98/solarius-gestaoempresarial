import { z } from "zod";
import { schemas } from "@/lib/domain";
import { v1 } from "@/lib/server/api-v1";
import { withSystem } from "@/lib/server/db";
import { HttpError } from "@/lib/server/http";
import { upsertPerformance } from "@/lib/server/perf-import";
export const dynamic = "force-dynamic";
const s = z.object({ rows: z.array(schemas.performance_metrics).min(1).max(1000) });
export const POST = v1("performance:write", async ({ org, json }) => {
  const { rows } = s.parse(await json());
  return withSystem(async (q) => { const ids = [...new Set(rows.map((r) => r.client_id))]; if ((await q("select id from clients where organization_id = $1 and id = any($2)", [org, ids])).length !== ids.length) throw new HttpError(422, "client_id não encontrado nesta empresa."); return upsertPerformance(q, org, rows, "api"); });
});
