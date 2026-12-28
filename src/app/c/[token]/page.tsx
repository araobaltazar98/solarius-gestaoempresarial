import { Mark } from "@/components/brand";
import { ClientLink } from "@/features/client-link";
import { withSystem } from "@/lib/server/db";
import { byToken, publicState } from "@/lib/server/journey";
export const metadata = { title: "Seu acompanhamento" };
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params; const s = await withSystem(async (q) => publicState(q, await byToken(q, token))).catch(() => null);
  if (!s) return <main className="grid min-h-dvh place-items-center p-6 text-center"><div><Mark className="mx-auto size-10" /><h1 className="mt-5 text-xl font-semibold">Este link não existe mais</h1><p className="mt-2 text-muted">Confira se você copiou o endereço inteiro ou peça um novo link.</p></div></main>;
  return <ClientLink token={token} initial={s} />;
}
