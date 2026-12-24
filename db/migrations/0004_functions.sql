-- ═════════════ Receita recorrente ═════════════
-- MRR na data d = soma das mensalidades vigentes, normalizadas por mês.
-- Usa o histórico de versões: reajustes não reescrevem meses passados.
-- Não inclui implementação, remuneração variável, % sobre mídia nem verba do cliente.
create function contract_mrr_at(org uuid, d date)
returns table(contract_id uuid, client_id uuid, amount numeric, assumed_renewal boolean)
language sql stable set search_path = public, app as $$
  select c.id, c.client_id, round(v.recurring_amount / v.billing_interval_months, 2),
         (c.end_date is not null and d > c.end_date)
  from contracts c
  cross join lateral (
    select cv.* from contract_versions cv
    where cv.contract_id = c.id and cv.status in ('ativo','suspenso')
    order by (cv.valid_from <= d) desc,
             case when cv.valid_from <= d then cv.valid_from end desc nulls last,
             case when cv.valid_from > d then cv.valid_from end asc,
             cv.version_no desc
    limit 1
  ) v
  where c.organization_id = org
    and c.start_date <= d
    and (c.terminated_on is null or c.terminated_on > d)
    and (c.end_date is null or d <= c.end_date or c.auto_renew)
    and v.status = 'ativo' and v.recurring_amount > 0
$$;

-- Situação efetiva: "próximo do vencimento" e "vencido" são calculados, nunca gravados.
create view contracts_view with (security_invoker = true) as
select c.*, cl.trade_name as client_name,
  round(c.recurring_amount / c.billing_interval_months, 2) as monthly_amount,
  case when c.status in ('ativo','suspenso') and c.end_date is not null then c.end_date - app.today() end as days_to_end,
  case
    when c.status = 'ativo' and c.end_date < app.today() and not c.auto_renew then 'vencido'
    when c.status = 'ativo' and c.end_date between app.today() and app.today() +
      coalesce((select max(x::int) from jsonb_array_elements_text(o.settings -> 'contract_alert_days') x), 90) then 'proximo_vencimento'
    else c.status end as effective_status,
  coalesce((select array_agg(s.name order by s.name) from contract_services cs join services s on s.id = cs.service_id where cs.contract_id = c.id), '{}') as service_names
from contracts c
join clients cl on cl.id = c.client_id
join organizations o on o.id = c.organization_id;
grant select on contracts_view to authenticated;

create view onboarding_view with (security_invoker = true) as
select i.*, c.trade_name as client_name, p.name as owner_name,
  t.total, t.done, t.not_applicable, t.overdue, t.blocked,
  case when t.total - t.not_applicable > 0 then round(100.0 * t.done / (t.total - t.not_applicable)) end as progress,
  coalesce(i.finished_on, app.today()) - i.started_on as days_in
from onboarding_instances i
join clients c on c.id = i.client_id
left join profiles p on p.id = i.owner_id
cross join lateral (
  select count(*)::int total,
    (count(*) filter (where status = 'concluida'))::int done,
    (count(*) filter (where status = 'nao_aplicavel'))::int not_applicable,
    (count(*) filter (where status not in ('concluida','nao_aplicavel') and due_on < app.today()))::int overdue,
    (count(*) filter (where status = 'bloqueada'))::int blocked
  from onboarding_tasks t where t.instance_id = i.id) t;
grant select on onboarding_view to authenticated;

-- ═════════════ Dados-base do dashboard ═════════════
-- Devolve fatos; as fórmulas dos indicadores ficam em src/lib/metrics.ts (testadas à parte).
create function dashboard_facts(org uuid, d_from date, d_to date, f_niche text default null, f_owner uuid default null, f_service uuid default null, f_client uuid default null, f_status text default null)
returns jsonb language plpgsql stable set search_path = public, app as $$
declare money boolean := app.has_perm(org, 'contracts.read'); res jsonb; t date := app.today(); ids uuid[];
begin
  if not app.has_perm(org, 'clients.read') then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  select coalesce(array_agg(c.id), '{}') into ids from clients c
   where c.organization_id = org and c.deleted_at is null
     and (f_niche is null or c.niche = f_niche) and (f_owner is null or c.owner_id = f_owner)
     and (f_client is null or c.id = f_client) and (f_status is null or c.status = f_status)
     and (f_service is null or exists (select 1 from contract_services cs join contracts k on k.id = cs.contract_id
                                       where k.client_id = c.id and cs.service_id = f_service and k.status in ('ativo','suspenso')));
  with m0 as (select client_id, sum(amount) a from contract_mrr_at(org, d_from - 1) group by 1),
       m1 as (select client_id, sum(amount) a from contract_mrr_at(org, least(d_to, t)) group by 1)
  select jsonb_build_object(
    'money', money, 'today', t,
    'clients', coalesce((select jsonb_agg(jsonb_build_object(
        'id', c.id, 'name', c.trade_name, 'niche', c.niche, 'status', c.status, 'owner_id', c.owner_id,
        'start', c.relationship_start, 'end', c.ended_on, 'media', c.media_budget_monthly, 'platforms', c.media_budget_by_platform,
        'mrr_start', case when money then coalesce(m0.a, 0) end, 'mrr_end', case when money then coalesce(m1.a, 0) end) order by c.trade_name)
      from clients c left join m0 on m0.client_id = c.id left join m1 on m1.client_id = c.id where c.id = any(ids)), '[]'),
    'history', (select jsonb_agg(jsonb_build_object('month', to_char(g, 'YYYY-MM'),
        'mrr', case when money then coalesce((select sum(x.amount) from contract_mrr_at(org, least((g + interval '1 month - 1 day')::date, t)) x where x.client_id = any(ids)), 0) end,
        'active', (select count(*) from clients c where c.id = any(ids) and c.relationship_start <= least((g + interval '1 month - 1 day')::date, t)
                   and (c.ended_on is null or c.ended_on > least((g + interval '1 month - 1 day')::date, t))),
        'base', (select count(*) from clients c where c.id = any(ids) and c.relationship_start < g::date and (c.ended_on is null or c.ended_on >= g::date)),
        'new', (select count(*) from clients c where c.id = any(ids) and date_trunc('month', c.relationship_start) = g),
        'lost', (select count(*) from clients c where c.id = any(ids) and c.relationship_start < g::date and date_trunc('month', c.ended_on) = g)) order by g)
      from generate_series(date_trunc('month', t::timestamp) - interval '11 months', date_trunc('month', t::timestamp), interval '1 month') g),
    'forecast', case when money then (select jsonb_agg(jsonb_build_object('month', to_char(g, 'YYYY-MM'), 'committed', f.a, 'renewal', f.b) order by g)
      from generate_series(date_trunc('month', t::timestamp) + interval '1 month', date_trunc('month', t::timestamp) + interval '12 months', interval '1 month') g
      cross join lateral (select coalesce(sum(amount) filter (where not assumed_renewal), 0) a, coalesce(sum(amount) filter (where assumed_renewal), 0) b
                          from contract_mrr_at(org, g::date) x where x.client_id = any(ids)) f) end,
    'expiring', case when money then coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'number', v.number, 'client_id', v.client_id, 'client', v.client_name,
        'end', v.end_date, 'days', v.days_to_end, 'amount', v.monthly_amount, 'auto_renew', v.auto_renew, 'status', v.effective_status) order by v.end_date)
      from contracts_view v where v.organization_id = org and v.client_id = any(ids) and v.effective_status in ('proximo_vencimento','vencido')), '[]') end
  ) into res;
  return res;
end $$;

-- ═════════════ Onboarding ═════════════
create function start_onboarding(org uuid, p_client uuid, p_template uuid, p_start date, p_owner uuid default null)
returns uuid language plpgsql set search_path = public, app as $$
declare iid uuid; tname text;
begin
  select name into tname from onboarding_templates where id = p_template and organization_id = org;
  if tname is null then raise exception 'Modelo de onboarding não encontrado.' using errcode = '23514'; end if;
  if not exists (select 1 from onboarding_steps where template_id = p_template) then
    raise exception 'O modelo não tem nenhuma tarefa.' using errcode = '23514'; end if;
  insert into onboarding_instances(organization_id, client_id, template_name, owner_id, started_on)
    values (org, p_client, tname, p_owner, coalesce(p_start, app.today())) returning id into iid;
  insert into onboarding_tasks(organization_id, instance_id, stage, stage_position, title, position, responsibility, priority, assignee_id, due_on)
    select org, iid, stage, stage_position, title, position, responsibility, priority,
           case when responsibility = 'agencia' then p_owner end, coalesce(p_start, app.today()) + due_offset_days
    from onboarding_steps where template_id = p_template;
  return iid;
end $$;

-- ═════════════ Exclusão definitiva (LGPD) ═════════════
create function purge_client(org uuid, p_client uuid) returns text[]
language plpgsql security definer set search_path = public, app as $$
declare files text[]; ids uuid[];
begin
  if org not in (select app.owner_org_ids()) then raise exception 'Somente o proprietário pode excluir definitivamente.' using errcode = '42501'; end if;
  if not exists (select 1 from clients where id = p_client and organization_id = org and deleted_at is not null) then
    raise exception 'Arquive o cliente antes de excluir definitivamente.' using errcode = '23514'; end if;
  select coalesce(array_agg(storage_path), '{}') into files from documents where organization_id = org and client_id = p_client;
  select array_agg(x) || p_client into ids from (
    select id x from client_contacts where client_id = p_client union all select id from client_assets where client_id = p_client
    union all select id from client_business_metrics where client_id = p_client union all select id from contracts where client_id = p_client
    union all select id from meetings where client_id = p_client union all select id from documents where client_id = p_client
    union all select id from onboarding_instances where client_id = p_client
    union all select k.id from onboarding_tasks k join onboarding_instances i on i.id = k.instance_id where i.client_id = p_client
    union all select cs.id from contract_services cs join contracts c on c.id = cs.contract_id where c.client_id = p_client) z;
  perform set_config('app.purging', 'on', true);
  delete from clients where id = p_client and organization_id = org;
  perform set_config('app.purging', '', true);
  -- remove valores pessoais também do histórico de auditoria
  update audit_logs set changes = '{}'::jsonb, entity_label = 'Dados excluídos'
   where organization_id = org and entity_id = any(coalesce(ids, array[p_client]));
  return files;
end $$;

-- ═════════════ Empresas ═════════════
create function create_organization(p_name text, p_demo boolean default false) returns uuid
language plpgsql security definer set search_path = public, app as $$
declare org uuid; tpl uuid; r record; uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Não autenticado.' using errcode = '42501'; end if;
  -- quem já participa de uma empresa só cria outra se for proprietário de alguma
  if exists (select 1 from organization_members where user_id = uid) and not exists (select 1 from app.owner_org_ids()) then
    raise exception 'Somente proprietários podem criar empresas.' using errcode = '42501'; end if;
  if (select count(*) from app.owner_org_ids()) >= 20 then raise exception 'Limite de empresas atingido.' using errcode = '23514'; end if;
  insert into organizations(name, is_demo, created_by) values (p_name, p_demo, uid) returning id into org;
  insert into roles(organization_id, key, name, description, position) values
    (org,'proprietario','Proprietário','Acesso total, inclusive equipe e exclusões',1),
    (org,'administrador','Administrador','Gestão completa, exceto alterar proprietários',2),
    (org,'financeiro','Financeiro','Contratos, valores e documentos',3),
    (org,'comercial','Comercial','Clientes, contratos e reuniões',4),
    (org,'gestor_trafego','Gestor de tráfego','Operação dos clientes, sem valores de contrato',5),
    (org,'customer_success','Customer Success','Relacionamento, onboarding e reuniões',6),
    (org,'colaborador','Colaborador','Consulta e onboarding',7),
    (org,'cliente_externo','Cliente externo','Reservado ao portal do cliente (Fase 5). Sem acesso por enquanto.',8);
  for r in select * from (values
    ('administrador', array(select key from permissions)),
    ('financeiro', array['clients.read','contracts.read','contracts.write','services.read','documents.read','documents.write','audit.read']),
    ('comercial', array['clients.read','clients.write','contracts.read','contracts.write','services.read','onboarding.read','meetings.read','meetings.write','documents.read','documents.write']),
    ('gestor_trafego', array['clients.read','clients.write','services.read','onboarding.read','onboarding.write','meetings.read','meetings.write','documents.read','documents.write']),
    ('customer_success', array['clients.read','clients.write','services.read','onboarding.read','onboarding.write','meetings.read','meetings.write','documents.read','documents.write']),
    ('colaborador', array['clients.read','services.read','onboarding.read','onboarding.write','meetings.read','documents.read'])
  ) v(k, perms) loop
    insert into role_permissions(organization_id, role_id, permission)
      select org, (select id from roles where organization_id = org and key = r.k), unnest(r.perms);
  end loop;
  insert into organization_members(organization_id, user_id, role_id)
    values (org, uid, (select id from roles where organization_id = org and key = 'proprietario'));

  insert into onboarding_templates(organization_id, name, description) values (org, 'Onboarding padrão — gestão de tráfego', 'Seis etapas, do contrato assinado à ativação das campanhas') returning id into tpl;
  insert into onboarding_steps(organization_id, template_id, stage, stage_position, title, position, due_offset_days, responsibility, priority)
  select org, tpl, s.stage, s.sp, x.title, x.ord, s.due, case when x.title like '*%' then 'cliente' else 'agencia' end, s.prio
  from (values
    ('Comercial',1,2,'alta',array['Proposta aprovada','Contrato enviado','*Contrato assinado','*Primeiro pagamento confirmado']),
    ('Briefing',2,5,'alta',array['*Dados empresariais','*Objetivos','*Público-alvo','*Diferenciais','*Histórico de campanhas','*Metas comerciais']),
    ('Acessos',3,7,'alta',array['*Meta Business Manager','*Contas de anúncios','*Google Ads','*Google Analytics','*Google Tag Manager','*CRM','*Site','*Domínio','*WhatsApp Business','*Ferramentas complementares']),
    ('Estrutura técnica',4,12,'media',array['Auditoria de contas','Auditoria de tracking','Validação de eventos','Pixel','Conversion API','GTM','GA4','UTMs','Integração com CRM','Testes de conversão']),
    ('Estratégia',5,16,'media',array['Planejamento de mídia','Distribuição de orçamento','Definição de KPIs','Estrutura de campanhas','Planejamento de criativos','*Aprovação estratégica']),
    ('Ativação',6,21,'media',array['Reunião de kickoff','Publicação das campanhas','Validação das campanhas','Monitoramento inicial','Encerramento do onboarding'])
  ) s(stage, sp, due, prio, items) cross join lateral unnest(s.items) with ordinality x(title, ord);
  update onboarding_steps set title = substr(title, 2) where template_id = tpl and title like '*%';
  return org;
end $$;

create function delete_demo_organization(org uuid) returns void
language plpgsql security definer set search_path = public, app as $$
begin
  if org not in (select app.owner_org_ids()) then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  if not exists (select 1 from organizations where id = org and is_demo) then raise exception 'Só ambientes de demonstração podem ser excluídos por aqui.' using errcode = '23514'; end if;
  perform set_config('app.purging', 'on', true);
  delete from clients where organization_id = org;
  delete from organizations where id = org;
  perform set_config('app.purging', '', true);
end $$;

-- Ambiente de demonstração: empresa separada, somente com dados fictícios.
create function create_demo_organization() returns uuid
language plpgsql security definer set search_path = public, app as $$
declare org uuid; uid uuid := auth.uid(); t date := app.today(); m date := date_trunc('month', app.today())::date;
  r record; cid uuid; kid uuid; oid uuid; tk record;
begin
  if exists (select 1 from organizations where is_demo and id in (select app.owner_org_ids())) then
    raise exception 'Você já tem um ambiente de demonstração.' using errcode = '23514'; end if;
  org := create_organization('Demonstração (dados fictícios)', true);
  insert into services(organization_id, name, category, reference_price, estimated_cost, estimated_hours, deliverables, delivery_mode) values
    (org,'Gestão de Meta Ads','Mídia paga',2500,900,18,'Campanhas, otimização semanal e relatório mensal','interno'),
    (org,'Gestão de Google Ads','Mídia paga',2200,800,15,'Campanhas de pesquisa e otimização semanal','interno'),
    (org,'Tracking','Dados',1800,600,12,'GTM, GA4 e Conversion API','interno'),
    (org,'Landing pages','Criação',3000,1500,20,'Página publicada e versão mobile','parceiro'),
    (org,'Gestão de criativos','Criação',1500,900,14,'8 peças por mês','terceirizado');
  for r in select * from (values
    ('Clínica Aurora','Saúde','São Paulo','SP',26,null::int,'ativo',4500,18000,'{"meta":12000,"google":6000}',5200,8,20),
    ('Odonto Vértice','Saúde','Santos','SP',20,null,'ativo',3200,9000,'{"meta":6000,"google":3000}',null,null,2),
    ('Studio Lume Arquitetura','Arquitetura','Curitiba','PR',16,null,'ativo',2800,6000,'{"meta":6000}',null,null,8),
    ('Rede Forma Fitness','Fitness','Goiânia','GO',14,null,'ativo',5200,25000,'{"meta":15000,"google":5000,"tiktok":5000}',6000,4,1),
    ('Imobiliária Horizonte','Imobiliário','Campinas','SP',11,null,'ativo',3900,15000,'{"meta":9000,"google":6000}',null,null,13),
    ('Colégio Trilha','Educação','Belo Horizonte','MG',9,null,'ativo',3500,11000,'{"meta":7000,"google":4000}',null,null,3),
    ('Dermaline Estética','Saúde','Brasília','DF',7,null,'ativo',4200,14000,'{"meta":14000}',3600,2,5),
    ('Café Serra Alta','E-commerce','Poços de Caldas','MG',5,null,'pausado',2400,5000,'{"meta":3000,"google":2000}',null,null,7),
    ('Instituto Movimento','Saúde','Rio de Janeiro','RJ',0,null,'onboarding',3800,12000,'{"meta":8000,"google":4000}',null,null,12),
    ('Pet Bairro','Varejo','São Paulo','SP',18,6,'cancelado',2100,4000,'{"meta":4000}',null,null,null),
    ('Loja Maré','E-commerce','Florianópolis','SC',13,2,'cancelado',2600,7000,'{"meta":7000}',null,null,null)
  ) v(name, niche, city, uf, ago, ended_ago, st, fee, media, plat, new_fee, new_ago, end_in) loop
    insert into clients(organization_id, trade_name, niche, city, state, status, relationship_start, ended_on, cancel_reason, owner_id, media_budget_monthly, media_budget_by_platform, source)
      values (org, r.name, r.niche, r.city, r.uf, r.st, case when r.ago = 0 then t - 9 else (m - make_interval(months => r.ago))::date + 4 end,
              case when r.ended_ago is not null then (m - make_interval(months => r.ended_ago))::date + 14 end,
              case when r.ended_ago is not null then 'Redução de orçamento' end, uid, r.media, r.plat::jsonb, 'Indicação') returning id into cid;
    insert into client_contacts(organization_id, client_id, name, job_title, email, is_decision_maker, preferred_channel)
      values (org, cid, 'Contato fictício', 'Direção', 'contato@exemplo.com.br', true, 'whatsapp');
    if r.st in ('cancelado') then
      insert into contracts(organization_id, client_id, number, status, start_date, terminated_on, termination_reason, recurring_amount, due_day, payment_method)
        values (org, cid, '', 'cancelado', (m - make_interval(months => r.ago))::date + 4, (m - make_interval(months => r.ended_ago))::date + 14, 'Redução de orçamento', r.fee, 10, 'pix') returning id into kid;
    else
      insert into contracts(organization_id, client_id, number, status, signed_on, start_date, end_date, auto_renew, recurring_amount, due_day, payment_method, adjustment_index)
        values (org, cid, '', 'ativo', (m - make_interval(months => r.ago))::date, case when r.ago = 0 then t - 9 else (m - make_interval(months => r.ago))::date + 4 end,
                (t + make_interval(months => r.end_in))::date - 6, r.end_in > 10, r.fee, 10, 'pix', 'ipca') returning id into kid;
      if r.new_fee is not null then
        update contracts set recurring_amount = r.new_fee, change_effective_on = (m - make_interval(months => r.new_ago))::date, change_kind = 'reajuste', change_note = 'Revisão de escopo' where id = kid;
      end if;
    end if;
    insert into contract_services(organization_id, contract_id, service_id)
      select org, kid, id from services where organization_id = org and (name = 'Gestão de Meta Ads' or (r.plat like '%google%' and name = 'Gestão de Google Ads'));
    if r.st = 'onboarding' then
      oid := start_onboarding(org, cid, (select id from onboarding_templates where organization_id = org limit 1), t - 9, uid);
      update onboarding_tasks set status = 'concluida' where instance_id = oid and stage_position <= 2;
      update onboarding_tasks set status = 'bloqueada', blocked_reason = 'Aguardando o cliente liberar o acesso' where instance_id = oid and title = 'Domínio';
      update onboarding_tasks set status = 'nao_aplicavel' where instance_id = oid and title = 'Ferramentas complementares';
    end if;
    if r.st in ('ativo','onboarding') then
      insert into meetings(organization_id, client_id, title, meeting_type, status, starts_at, duration_minutes, owner_id, agenda)
        values (org, cid, 'Alinhamento mensal', 'acompanhamento', 'realizada', now() - interval '12 days', 45, uid, 'Resultados do mês e próximos passos'),
               (org, cid, 'Reunião de resultados', 'resultado', 'agendada', date_trunc('hour', now()) + make_interval(days => 2 + r.ago % 9), 45, uid, 'Análise de metas');
    end if;
  end loop;
  return org;
end $$;

-- ═════════════ Busca global (respeita RLS) ═════════════
create function global_search(org uuid, q text) returns table(kind text, id uuid, client_id uuid, title text, subtitle text)
language sql stable set search_path = public, app as $$
  with p as (select '%' || replace(replace(replace(btrim(q), '\', '\\'), '%', '\%'), '_', '\_') || '%' pat)
  (select 'cliente', c.id, c.id, c.trade_name, concat_ws(' · ', c.niche, c.city) from clients c, p where c.organization_id = org and c.deleted_at is null and (c.trade_name ilike pat or c.legal_name ilike pat or c.tax_id ilike pat) order by c.trade_name limit 6)
  union all (select 'contato', x.id, x.client_id, x.name, concat_ws(' · ', c.trade_name, x.email) from client_contacts x join clients c on c.id = x.client_id, p where x.organization_id = org and c.deleted_at is null and (x.name ilike pat or x.email ilike pat or x.whatsapp ilike pat) limit 5)
  union all (select 'contrato', k.id, k.client_id, k.number, c.trade_name from contracts k join clients c on c.id = k.client_id, p where k.organization_id = org and (k.number ilike pat or c.trade_name ilike pat) limit 5)
  union all (select 'reuniao', m.id, m.client_id, m.title, c.trade_name from meetings m join clients c on c.id = m.client_id, p where m.organization_id = org and (m.title ilike pat) order by m.starts_at desc limit 5)
  union all (select 'documento', d.id, d.client_id, d.name, c.trade_name from documents d left join clients c on c.id = d.client_id, p where d.organization_id = org and d.category <> 'logo' and d.name ilike pat limit 5)
  union all (select 'servico', s.id, null, s.name, s.category from services s, p where s.organization_id = org and s.name ilike pat limit 5)
$$;

revoke all on all functions in schema public from public;
grant execute on all functions in schema public to authenticated;
revoke all on all functions in schema app from public;
grant execute on function app.org_ids, app.member_org_ids, app.owner_org_ids, app.has_perm, app.today, app.touch, app.lock_org, app.clients_before, app.clients_guard_archive, app.contracts_guard_delete, app.onboarding_task_before, app.onboarding_instance_before to authenticated;

-- Só o serviço de login pode contar empresas de uma pessoa (não exposto às consultas de negócio).
create function member_org_count(uid uuid) returns bigint language sql stable security definer set search_path = '' as $$
  select count(*) from public.organization_members where user_id = uid
$$;
revoke all on function member_org_count(uuid) from public, authenticated;
grant usage on schema public to solarius_auth;
grant execute on function member_org_count(uuid) to solarius_auth;
