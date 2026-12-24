import { smtpReady } from "@/lib/server/mail";
import { route } from "@/lib/server/http";
export const dynamic = "force-dynamic";
export const GET = route(async ({ user, userId, db }) => {
  const orgs = await db((q) => q(`
    select o.id, o.name, o.is_demo, o.settings, (select to_jsonb(s) from (select s.plan_key, p.name plan, s.status, s.trial_ends_on, p.max_clients, p.max_members from subscriptions s join plans p on p.key = s.plan_key where s.organization_id = o.id) s) subscription, (select count(*) from clients c where c.organization_id = o.id and c.is_test and c.deleted_at is null) test_clients, r.key role_key, r.name role_name,
      case when r.key = 'proprietario' then (select array_agg(key) from permissions)
           else coalesce((select array_agg(permission) from role_permissions rp where rp.role_id = r.id), '{}') end permissions
    from organization_members m join organizations o on o.id = m.organization_id join roles r on r.id = m.role_id
    where m.user_id = $1 and m.status = 'ativo' order by o.is_demo, o.created_at`, [userId]));
  const [{ a }] = await db((q) => q("select app.is_platform_admin() a"));
  return { platformAdmin: a, user: { id: user.id, name: user.name, email: user.email, twoFactorEnabled: (user as any).twoFactorEnabled ?? false }, orgs, smtp: smtpReady() };
}, { org: false });
