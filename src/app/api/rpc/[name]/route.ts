import { z } from "zod";
import { SUGGESTED_SERVICES } from "@/lib/suggested";
import { dropFile } from "@/lib/server/files";
import { HttpError, route } from "@/lib/server/http";
import type { Q } from "@/lib/server/db";
export const dynamic = "force-dynamic";

const nul = <T extends z.ZodType>(t: T) => z.preprocess((v) => (v === "" || v === undefined ? null : v), t.nullable());
const id = nul(z.uuid());
type Fn = { schema: z.ZodType; run: (q: Q, org: string, v: any, after: (() => Promise<unknown>)[]) => Promise<unknown> };
const fns: Record<string, Fn> = {
  dashboard: {
    schema: z.object({ from: z.iso.date(), to: z.iso.date(), niche: nul(z.string().max(80)), owner_id: id, service_id: id, client_id: id, status: nul(z.string().max(20)) }).refine((v) => v.from <= v.to, "A data inicial deve vir antes da final."),
    run: async (q, org, v) => (await q("select dashboard_facts($1,$2,$3,$4,$5,$6,$7,$8) f", [org, v.from, v.to, v.niche, v.owner_id, v.service_id, v.client_id, v.status]))[0].f,
  },
  search: { schema: z.object({ q: z.string().trim().min(2).max(80) }), run: (q, org, v) => q("select * from global_search($1,$2)", [org, v.q]) },
  start_onboarding: {
    schema: z.object({ client_id: z.uuid("Selecione o cliente."), template_id: z.uuid("Selecione o modelo."), start: nul(z.iso.date()), owner_id: id }),
    run: async (q, org, v) => (await q("select start_onboarding($1,$2,$3,$4,$5) id", [org, v.client_id, v.template_id, v.start, v.owner_id]))[0],
  },
  update_organization: {
    schema: z.object({ name: z.string().trim().min(2, "Informe o nome.").max(120), contract_alert_days: z.array(z.number().int().min(1).max(365)).min(1, "Informe ao menos um prazo.").max(10) }),
    run: async (q, org, v) => {
      const r = await q("update organizations set name = $2, settings = settings || $3::jsonb where id = $1 returning id", [org, v.name, JSON.stringify({ contract_alert_days: [...new Set(v.contract_alert_days as number[])].sort((a, b) => b - a) })]);
      if (!r.length) throw new HttpError(403, "Você não tem permissão para esta ação.");
    },
  },
  create_organization: { schema: z.object({ name: z.string().trim().min(2, "Informe o nome.").max(120) }), run: async (q, _o, v) => (await q("select create_organization($1) id", [v.name]))[0] },
  create_demo: { schema: z.any(), run: async (q) => (await q("select create_demo_organization() id"))[0] },
  delete_demo: {
    schema: z.any(),
    run: async (q, org, _v, after) => { const f = await q("select storage_path p from documents where organization_id = $1", [org]); await q("select delete_demo_organization($1)", [org]); after.push(...f.map((x) => () => dropFile(x.p))); },
  },
  purge_client: {
    schema: z.object({ client_id: z.uuid(), confirm: z.string() }),
    run: async (q, org, v, after) => {
      const [c] = await q("select trade_name from clients where id = $1 and organization_id = $2", [v.client_id, org]);
      if (!c || c.trade_name !== v.confirm.trim()) throw new HttpError(422, "O nome digitado não confere.");
      const [{ f }] = await q("select purge_client($1,$2) f", [org, v.client_id]);
      after.push(...(f as string[]).map((p) => () => dropFile(p)));
    },
  },
  suggest_services: {
    schema: z.any(),
    run: async (q, org) => { for (const [name, category] of SUGGESTED_SERVICES) await q("insert into services(organization_id, name, category) values($1,$2,$3) on conflict do nothing", [org, name, category]); },
  },
};

export const POST = route(async ({ db, org, params, json }) => {
  const f = Object.hasOwn(fns, params.name) ? fns[params.name] : null;
  if (!f) throw new HttpError(404, "Ação não encontrada.");
  const v = f.schema.parse(await json());
  const after: (() => Promise<unknown>)[] = [];
  const out = await db((q) => f.run(q, org, v, after));
  await Promise.allSettled(after.map((x) => x())); // arquivos só saem do disco depois do commit
  return out;
});
