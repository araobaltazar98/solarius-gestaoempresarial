import { appPool } from "@/lib/server/db";
export const dynamic = "force-dynamic";
export async function GET() {
  try { await appPool().query("select 1"); return Response.json({ status: "ok" }); }
  catch { return Response.json({ status: "erro" }, { status: 503 }); }
}
