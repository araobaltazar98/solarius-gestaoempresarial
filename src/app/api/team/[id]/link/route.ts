import { passwordLink } from "@/lib/server/auth";
import { authPool } from "@/lib/server/db";
import { HttpError, isUuid, route } from "@/lib/server/http";
export const dynamic = "force-dynamic";
/** Gera link de nova senha. Só vale para quem pertence exclusivamente a esta empresa; do contrário seria possível assumir a conta da pessoa em outra. */
export const POST = route(async ({ db, org, params }) => {
  if (!isUuid(params.id)) throw new HttpError(404, "Membro não encontrado.");
  const m = await db(async (q) => {
    if (!(await q("select app.has_perm($1,'team.manage') ok", [org]))[0].ok) throw new HttpError(403, "Você não tem permissão para esta ação.");
    const [row] = await q("select m.user_id, p.email, r.key, $1::uuid in (select app.owner_org_ids()) is_owner from organization_members m join profiles p on p.id = m.user_id join roles r on r.id = m.role_id where m.id = $2 and m.organization_id = $1", [org, params.id]);
    return row;
  });
  if (!m) throw new HttpError(404, "Membro não encontrado.");
  if (m.key === "proprietario" && !m.is_owner) throw new HttpError(403, "Somente um proprietário pode redefinir a senha de outro.");
  const { rows } = await authPool().query("select public.member_org_count($1) n", [m.user_id]);
  if (Number(rows[0].n) !== 1) throw new HttpError(409, "Esta pessoa participa de mais de uma empresa e deve redefinir a senha pela tela de login.");
  return { link: await passwordLink(m.email) };
});
