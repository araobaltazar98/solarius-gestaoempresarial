import { z } from "zod";
import { schemas } from "@/lib/domain";
import { route } from "@/lib/server/http";
import { upsertPerformance } from "@/lib/server/perf-import";
export const dynamic = "force-dynamic";
export const POST = route(async ({ db, org, json }) => { const { rows } = z.object({ rows: z.array(schemas.performance_metrics).min(1, "Nenhuma linha válida.").max(5000, "Máximo de 5.000 linhas por importação.") }).parse(await json()); return db((q) => upsertPerformance(q, org, rows, "csv")); });
