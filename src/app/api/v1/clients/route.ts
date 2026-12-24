import { v1 } from "@/lib/server/api-v1";
import { withSystem } from "@/lib/server/db";
export const dynamic = "force-dynamic";
export const GET = v1("clients:read", ({ org }) => withSystem((q) => q("select id, trade_name nome, niche nicho, status from clients where organization_id = $1 and deleted_at is null order by trade_name", [org])));
