import { smtpReady } from "@/lib/server/mail";
import { route } from "@/lib/server/http";
export const dynamic = "force-dynamic";
export const GET = route(async ({ user, userId, db }) => {
  const orgs = await db((q) => q(`
    select o.id, o.name, o.is_demo, o.settings, r.key role_key, r.name role_name,
      case when r.key = 'proprietario' then (select array_agg(key) from permissions)
           else coalesce((select array_agg(permission) from role_permissions rp where rp.role_id = r.id), '{}') end permissions
    from organization_members m join organizations o on o.id = m.organization_id join roles r on r.id = m.role_id
    where m.user_id = $1 and m.status = 'ativo' order by o.is_demo, o.created_at`, [userId]));
  return { user: { id: user.id, name: user.name, email: user.email, twoFactorEnabled: (user as any).twoFactorEnabled ?? false }, orgs, smtp: smtpReady() };
}, { org: false });
