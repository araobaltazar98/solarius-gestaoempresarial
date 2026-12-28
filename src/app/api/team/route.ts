import { randomBytes } from "node:crypto";
import { z } from "zod";
import { auth, passwordLink } from "@/lib/server/auth";
import { authPool } from "@/lib/server/db";
import { HttpError, route } from "@/lib/server/http";
import { sendMail } from "@/lib/server/mail";
export const dynamic = "force-dynamic";

export const GET = route(({ db, org }) => db(async (q) => ({
  members: await q(`select m.id, m.user_id, m.role_id, m.job_title, m.weekly_hours, m.status, m.created_at, p.name, p.email, r.key role_key, r.name role_name
    from organization_members m join profiles p on p.id = m.user_id join roles r on r.id = m.role_id where m.organization_id = $1 order by r.position, p.name`, [org]),
  roles: await q(`select r.*, coalesce((select array_agg(permission) from role_permissions rp where rp.role_id = r.id), '{}') permissions from roles r where organization_id = $1 order by position`, [org]),
  permissions: await q("select * from permissions order by position"),
})));

const body = z.object({ name: z.string().trim().min(2, "Informe o nome.").max(120), email: z.email("E-mail inválido.").transform((s) => s.toLowerCase()), role_id: z.uuid("Selecione a função."), job_title: z.string().trim().max(120).nullish(), client_id: z.uuid().nullish() });
export const POST = route(async ({ db, org, json }) => {
  const v = body.parse(await json());
  let external = false;
  // Confere permissão e função antes de criar qualquer conta.
  await db(async (q) => {
    if (!(await q("select app.has_perm($1,'team.manage') ok", [org]))[0].ok) throw new HttpError(403, "Você não tem permissão para esta ação.");
    const [r] = await q("select key from roles where id = $1 and organization_id = $2", [v.role_id, org]);
    if (!r) throw new HttpError(422, "Função inválida.");
    external = r.key === "cliente_externo";
    if (external && !(v.client_id && (await q("select 1 from clients where id = $1 and organization_id = $2", [v.client_id, org])).length)) throw new HttpError(422, "Selecione o cliente que esta pessoa vai acompanhar.");
  });
  const { rows: [found] } = await authPool().query(`select id from "user" where lower(email) = $1`, [v.email]);
  let userId: string = found?.id, created = false;
  if (!userId) { ({ user: { id: userId } } = await auth().api.signUpEmail({ body: { name: v.name, email: v.email, password: randomBytes(32).toString("base64url") } })); created = true; }
  try { await db(async (q) => { await q("insert into organization_members(organization_id, user_id, role_id, job_title) values($1,$2,$3,$4)", [org, userId, v.role_id, v.job_title || null]); if (external) await q("insert into portal_access(organization_id, user_id, client_id) values($1,$2,$3)", [org, userId, v.client_id]); }); }
  catch (e) { if (created) await authPool().query(`delete from "user" where id = $1`, [userId]); throw e; }
  if (!created) return { link: null, emailed: false };
  const link = await passwordLink(v.email);
  const emailed = await sendMail(v.email, "Seu acesso ao sistema Arão Baltazar", `Olá, ${v.name}.\n\nDefina sua senha para entrar (link válido por 24 horas):\n${link}`).catch(() => false);
  return { link, emailed };
});
