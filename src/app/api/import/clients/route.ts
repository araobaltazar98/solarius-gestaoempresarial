import { z } from "zod";
import { schemas } from "@/lib/domain";
import { route } from "@/lib/server/http";
import { create } from "@/lib/server/resources";
export const dynamic = "force-dynamic";
/** Importa tudo ou nada: se uma linha falhar no banco, nenhuma entra. */
export const POST = route(async ({ db, org, json }) => {
  const { rows } = z.object({ rows: z.array(schemas.clients.partial({ media_budget_by_platform: true, deleted_at: true }).omit({ deleted_at: true, logo_document_id: true })).min(1, "Nenhuma linha válida.").max(1000, "Máximo de 1.000 linhas por importação.") }).parse(await json());
  await db(async (q) => { for (const r of rows) await create(q, org, "clients", { media_budget_by_platform: {}, ...r }); });
  return { imported: rows.length };
});
