import { route } from "@/lib/server/http";
import { create, list } from "@/lib/server/resources";
export const dynamic = "force-dynamic";
export const GET = route(({ db, org, params, req }) => db((q) => list(q, org, params.resource, new URL(req.url).searchParams)));
export const POST = route(async ({ db, org, params, json }) => { const b = await json(); return db((q) => create(q, org, params.resource, b)); });
