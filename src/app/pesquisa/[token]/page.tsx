import { AuthShell } from "@/components/brand";
import { SurveyForm } from "@/components/survey-form";
import { withSystem } from "@/lib/server/db";
export const metadata = { title: "Pesquisa" };
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params; const [s] = await withSystem((q) => q("select s.kind, coalesce(nullif(o.settings -> 'brand' ->> 'name', ''), o.name) org from satisfaction_surveys s join organizations o on o.id = s.organization_id where s.token = $1 and s.status = 'enviada' and s.expires_at > now()", [token]));
  return s ? <AuthShell brand={s.org} title={s.kind === "nps" ? `De 0 a 10, quanto você recomendaria a ${s.org}?` : `De 0 a 10, qual sua satisfação com a ${s.org}?`}><SurveyForm token={token} /></AuthShell> : <AuthShell title="Pesquisa encerrada" sub="Ela já foi respondida ou o prazo terminou."><span /></AuthShell>;
}
