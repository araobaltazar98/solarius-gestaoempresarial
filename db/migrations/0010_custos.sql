-- Custo definido como percentual da receita (imposto, comissão). Ou valor fixo, ou percentual: nunca os dois.
alter table recurring_transactions add column pct numeric(6,3) check (pct > 0 and pct <= 100);
alter table recurring_transactions alter column amount drop not null;
alter table recurring_transactions add constraint recurring_value check ((amount is null) <> (pct is null));
alter table recurring_transactions add constraint recurring_pct_monthly check (pct is null or interval_months = 1);

create or replace function generate_month(org uuid, p_month date) returns int language plpgsql set search_path = public, app as $$
declare m date := date_trunc('month', p_month)::date; last date := (date_trunc('month', p_month) + interval '1 month - 1 day')::date; n int := 0; k int; rec uuid; avu uuid; v_base numeric; item record; v_amount numeric;
begin
  if auth.uid() is not null and not app.has_perm(org, 'finance.write') then raise exception 'Você não tem permissão para esta ação.' using errcode = '42501'; end if;
  select id into rec from financial_categories where organization_id = org and dre_group = 'receita_recorrente' and is_active order by created_at limit 1;
  select id into avu from financial_categories where organization_id = org and dre_group = 'receita_avulsa' and is_active order by created_at limit 1;
  if rec is null or avu is null then raise exception 'Cadastre categorias de receita recorrente e avulsa.' using errcode = '23514'; end if;
  insert into financial_transactions(organization_id, kind, description, category_id, client_id, contract_id, amount, competence_on, due_on, spread_months, payment_method, auto_key)
  select org, 'receita', 'Mensalidade ' || c.number || ' ' || to_char(m, 'MM/YYYY'), rec, c.client_id, c.id, round(x.amount * v.billing_interval_months, 2), greatest(m, c.start_date),
         greatest(c.start_date, m + least(coalesce(c.due_day, 10), extract(day from last)::int) - 1), v.billing_interval_months, c.payment_method, 'contract:' || c.id || ':' || to_char(m, 'YYYY-MM')
  from contracts c join lateral (select * from contract_mrr_at(org, greatest(m, c.start_date)) z where z.contract_id = c.id) x on true
  join lateral (select billing_interval_months from contract_versions cv where cv.contract_id = c.id and cv.status = 'ativo' and cv.valid_from <= last order by valid_from desc, version_no desc limit 1) v on true
  where c.organization_id = org and c.start_date <= last and ((extract(year from m) - extract(year from c.start_date)) * 12 + extract(month from m) - extract(month from c.start_date))::int % v.billing_interval_months = 0
  on conflict (organization_id, auto_key) do nothing;
  get diagnostics k = row_count; n := n + k;
  insert into financial_transactions(organization_id, kind, description, category_id, client_id, contract_id, amount, competence_on, due_on, payment_method, auto_key)
  select org, 'receita', 'Implementação ' || c.number, avu, c.client_id, c.id, c.setup_fee, c.start_date, c.start_date, c.payment_method, 'setup:' || c.id
  from contracts c where c.organization_id = org and c.status = 'ativo' and c.setup_fee > 0 and c.start_date between m and last on conflict (organization_id, auto_key) do nothing;
  get diagnostics k = row_count; n := n + k;
  insert into financial_transactions(organization_id, kind, description, category_id, cost_center_id, client_id, recurring_id, supplier, amount, competence_on, due_on, spread_months, auto_key)
  select org, r.kind, r.description, r.category_id, r.cost_center_id, r.client_id, r.id, r.supplier, r.amount, m, greatest(least(r.starts_on, last), m + least(r.due_day, extract(day from last)::int) - 1), r.interval_months, 'recurring:' || r.id || ':' || to_char(m, 'YYYY-MM')
  from recurring_transactions r where r.organization_id = org and r.is_active and r.pct is null and date_trunc('month', r.starts_on) <= m and (r.ends_on is null or r.ends_on >= m)
    and ((extract(year from m) - extract(year from r.starts_on)) * 12 + extract(month from m) - extract(month from r.starts_on))::int % r.interval_months = 0
  on conflict (organization_id, auto_key) do nothing;
  get diagnostics k = row_count; n := n + k;
  -- Custos em % da receita: acompanham a receita do mês enquanto estiverem em aberto. O que já foi pago ou excluído não muda.
  select coalesce(sum(a.amount), 0) into v_base from accruals a join financial_categories g on g.id = a.category_id where a.organization_id = org and a.status <> 'cancelado' and a.competence_on between m and last and g.dre_group in ('receita_recorrente','receita_avulsa');
  for item in select * from recurring_transactions x where x.organization_id = org and x.is_active and x.pct is not null and date_trunc('month', x.starts_on) <= m and (x.ends_on is null or x.ends_on >= m) loop
    v_amount := round(v_base * item.pct / 100, 2);
    if v_amount > 0 then
      insert into financial_transactions(organization_id, kind, description, category_id, cost_center_id, client_id, recurring_id, supplier, amount, competence_on, due_on, auto_key)
        values (org, item.kind, item.description, item.category_id, item.cost_center_id, item.client_id, item.id, item.supplier, v_amount, m, greatest(least(item.starts_on, last), m + least(item.due_day, extract(day from last)::int) - 1), 'recurring:' || item.id || ':' || to_char(m, 'YYYY-MM')) on conflict (organization_id, auto_key) do nothing;
      get diagnostics k = row_count; n := n + k;
      update financial_transactions set amount = v_amount where organization_id = org and auto_key = 'recurring:' || item.id || ':' || to_char(m, 'YYYY-MM') and status = 'aberto' and amount <> v_amount;
    else delete from financial_transactions where organization_id = org and auto_key = 'recurring:' || item.id || ':' || to_char(m, 'YYYY-MM') and status = 'aberto';
    end if;
  end loop;
  return n;
end $$;

-- Base da margem: receita recorrente de hoje (e quanto dela é de cliente de teste) e o que já foi lançado no mês
create function margin_facts(org uuid, p_month date) returns jsonb language plpgsql stable set search_path = public, app as $$
begin
  if not app.has_perm(org, 'finance.read') then raise exception 'Você não tem permissão para esta ação.' using errcode = '42501'; end if;
  return (select jsonb_build_object('mrr', coalesce(sum(x.amount), 0), 'test', coalesce(sum(x.amount) filter (where c.is_test), 0)) from contract_mrr_at(org, app.today()) x join clients c on c.id = x.client_id)
    || jsonb_build_object('month', coalesce((select jsonb_object_agg(dre_group, a) from (select dre_group, sum(amount) a from dre_facts(org, date_trunc('month', p_month)::date, (date_trunc('month', p_month) + interval '1 month - 1 day')::date, 'competencia') group by 1) z), '{}'));
end $$;
revoke all on function margin_facts from public;
grant execute on function margin_facts to authenticated;
