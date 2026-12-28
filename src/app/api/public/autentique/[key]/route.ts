import { withSystem } from "@/lib/server/db";
import { pendingSignatures } from "@/lib/server/journey";
export const dynamic = "force-dynamic";
/** Aviso da Autentique. O conteúdo recebido não é usado: ele só dispara a consulta oficial, com a nossa chave. */
export async function POST(_: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params; if (!/^[\w-]{20,64}$/.test(key)) return Response.json({ ok: true });
  const [i] = await withSystem((q) => q("select organization_id from integrations where provider = 'autentique' and config ->> 'hook' = $1", [key])); if (i) await pendingSignatures(i.organization_id); return Response.json({ ok: true });
}
