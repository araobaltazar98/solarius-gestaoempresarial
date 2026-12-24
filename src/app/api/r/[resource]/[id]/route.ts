import { route } from "@/lib/server/http";
import { get, remove, update } from "@/lib/server/resources";
export const dynamic = "force-dynamic";
export const GET = route(({ db, org, params }) => db((q) => get(q, org, params.resource, params.id)));
export const PATCH = route(async ({ db, org, params, json }) => { const b = await json(); return db((q) => update(q, org, params.resource, params.id, b)); });
export const DELETE = route(async ({ db, org, params }) => { await db((q) => remove(q, org, params.resource, params.id)); });
