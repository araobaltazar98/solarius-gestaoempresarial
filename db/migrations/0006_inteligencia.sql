-- ═════════════ FASE 3: performance, Customer Success e alertas ═════════════
create table media_budgets (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null, client_id uuid not null,
  month date not null check (extract(day from month) = 1), platform text not null check (platform in ('meta','google','tiktok','linkedin','outras')),
  planned numeric(14,2) not null check (planned >= 0), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (client_id, month, platform), foreign key (organization_id, client_id) references clients(organization_id, id) on delete cascade);

-- Uma linha por dia, plataforma e campanha (campanha vazia = total da conta)
create table performance_metrics (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null, client_id uuid not null,
  day date not null check (day >= date '2015-01-01'), platform text not null check (platform in ('meta','google','tiktok','linkedin','outras')), campaign text not null default '',
  investment numeric(14,2) not null default 0 check (investment >= 0),
  impressions bigint check (impressions >= 0), reach bigint check (reach >= 0), clicks bigint check (clicks >= 0), leads int check (leads >= 0), qualified_leads int check (qualified_leads >= 0),
  appointments int check (appointments >= 0), attendances int check (attendances >= 0), sales int check (sales >= 0), revenue numeric(14,2) check (revenue >= 0),
  source text not null default 'manual' check (source in ('manual','csv','api','meta')), attribution text,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (client_id, day, platform, campaign), foreign key (organization_id, client_id) references clients(organization_id, id) on delete cascade);
create index on performance_metrics(organization_id, day);

create table performance_targets (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null, client_id uuid not null,
  metric text not null check (metric in ('investment','leads','qualified_leads','appointments','attendances','sales','revenue','cpl','cpql','cpa','cac','roas','ctr','cpc','cpm')),
  target numeric(14,4) not null check (target > 0), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (client_id, metric), foreign key (organization_id, client_id) references clients(organization_id, id) on delete cascade);

create table satisfaction_surveys (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null, client_id uuid not null,
  kind text not null default 'nps' check (kind in ('nps','csat')), score int check (score between 0 and 10), comment text, respondent text,
  status text not null default 'respondida' check (status in ('enviada','respondida')), token text unique, expires_at timestamptz, answered_at timestamptz,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check ((status = 'respondida') = (score is not null)), foreign key (organization_id, client_id) references clients(organization_id, id) on delete cascade);

create table health_assessments (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null, client_id uuid not null,
  criterion text not null check (criterion in ('performance','satisfacao','adimplencia','engajamento','entregas','relacionamento')),
  score int not null check (score between 0 and 100), note text, created_by uuid default auth.uid(), created_at timestamptz not null default now(),
  foreign key (organization_id, client_id) references clients(organization_id, id) on delete cascade);
create index on health_assessments(client_id, criterion, created_at desc);

create table health_scores (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null, client_id uuid not null, day date not null default app.today(),
  score int check (score between 0 and 100), coverage int not null, detail jsonb not null, created_at timestamptz not null default now(),
  unique (client_id, day), foreign key (organization_id, client_id) references clients(organization_id, id) on delete cascade);

create table retention_plans (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null, client_id uuid not null,
  title text not null check (length(btrim(title)) between 2 and 200), reason text, actions text, status text not null default 'aberto' check (status in ('aberto','recuperado','perdido')),
  owner_id uuid, due_on date, created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  foreign key (organization_id, client_id) references clients(organization_id, id) on delete cascade,
  foreign key (organization_id, owner_id) references organization_members(organization_id, user_id) on delete set null (owner_id));

create table alerts (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references organizations(id) on delete cascade,
  kind text not null, severity text not null check (severity in ('info','atencao','critico')), title text not null, body text, link text, client_id uuid,
  permission text not null references permissions(key), dedupe_key text not null,
  status text not null default 'aberto' check (status in ('aberto','resolvido','ignorado')), created_at timestamptz not null default now(), closed_at timestamptz,
  unique (organization_id, dedupe_key), foreign key (organization_id, client_id) references clients(organization_id, id) on delete cascade);
create table notifications (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references organizations(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade, title text not null, body text, link text, read_at timestamptz, created_at timestamptz not null default now());
create index on notifications(user_id, organization_id, created_at desc);

create function app.notify(org uuid, uid uuid, t text, b text, l text) returns void language sql security definer set search_path = '' as $$
  insert into public.notifications(organization_id, user_id, title, body, link) select org, uid, left(t, 200), left(b, 500), l
  where uid is not null and uid is distinct from auth.uid() and exists (select 1 from public.organization_members where organization_id = org and user_id = uid and status = 'ativo')
$$;
revoke all on function app.notify from public;
create function app.task_notify() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.assignee_id is not null and (tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id) then perform app.notify(new.organization_id, new.assignee_id, 'Nova tarefa para você', new.title, '/tarefas?id=' || new.id); end if;
  if tg_op = 'UPDATE' then
    if new.status = 'em_revisao' and old.status <> 'em_revisao' and new.needs_approval then perform app.notify(new.organization_id, new.created_by, 'Tarefa aguardando aprovação', new.title, '/tarefas?id=' || new.id); end if;
    if new.approved_at is not null and old.approved_at is null then perform app.notify(new.organization_id, new.assignee_id, 'Tarefa aprovada', new.title, '/tarefas?id=' || new.id); end if;
  end if;
  return null;
end $$;
create trigger x_notify after insert or update on tasks for each row execute function app.task_notify();

-- Critérios do Health Score. Sem informação = nulo (nunca zero): o peso é redistribuído entre os disponíveis.
create function app.health_criteria(p_client uuid) returns jsonb language plpgsql stable security definer set search_path = public, app as $$
declare t date := app.today(); r jsonb := '{}'; k text; m record; v numeric; n int; last_at date;
begin
  -- performance: atingimento médio das metas nos últimos 30 dias
  select sum(investment) inv, sum(leads) leads, sum(qualified_leads) ql, sum(appointments) ap, sum(attendances) att, sum(sales) sales, sum(revenue) rev, sum(clicks) clicks, sum(impressions) imp into m
    from performance_metrics where client_id = p_client and day between t - 30 and t - 1;
  if m.inv is not null then
    select avg(least(1, case when metric in ('cpl','cpql','cpa','cac','cpc','cpm') then target / nullif(actual, 0) else actual / target end)) * 100 into v from (
      select metric, target, case metric when 'investment' then m.inv when 'leads' then m.leads when 'qualified_leads' then m.ql when 'appointments' then m.ap when 'attendances' then m.att when 'sales' then m.sales when 'revenue' then m.rev
        when 'cpl' then m.inv / nullif(m.leads, 0) when 'cpql' then m.inv / nullif(m.ql, 0) when 'cpa' then m.inv / nullif(m.ap, 0) when 'cac' then m.inv / nullif(m.sales, 0) when 'roas' then m.rev / nullif(m.inv, 0)
        when 'ctr' then 100.0 * m.clicks / nullif(m.imp, 0) when 'cpc' then m.inv / nullif(m.clicks, 0) when 'cpm' then 1000 * m.inv / nullif(m.imp, 0) end actual
      from performance_targets where client_id = p_client) z where actual is not null;
    r := r || jsonb_build_object('performance', round(v)); end if;
  select round(avg(score) * 10) into v from (select score from satisfaction_surveys where client_id = p_client and status = 'respondida' and coalesce(answered_at, created_at) > now() - interval '180 days' order by coalesce(answered_at, created_at) desc limit 3) z;
  r := r || jsonb_build_object('satisfacao', v);
  select round(100 * (1 - coalesce(sum(amount) filter (where status = 'aberto' and due_on < t), 0) / nullif(sum(amount), 0))) into v from transactions_view where client_id = p_client and kind = 'receita' and status <> 'cancelado' and dre_group <> 'verba_midia' and due_on between t - 90 and t;
  r := r || jsonb_build_object('adimplencia', v);
  select max(d) into last_at from (select (starts_at at time zone 'America/Sao_Paulo')::date d from meetings where client_id = p_client and status = 'realizada' union all select occurred_at::date from client_events where client_id = p_client and source = 'manual' and kind in ('contato','elogio','reclamacao')) z where d <= t;
  r := r || jsonb_build_object('engajamento', case when last_at is null then null when t - last_at <= 15 then 100 when t - last_at <= 30 then 80 when t - last_at <= 45 then 50 when t - last_at <= 60 then 25 else 0 end);
  select count(*), round(100.0 * count(*) filter (where done_on <= due_on) / nullif(count(*), 0)) into n, v from (
    select due_on, completed_at::date done_on from tasks where client_id = p_client and status <> 'cancelada' and due_on between t - 60 and t - 1
    union all select k2.due_on, k2.completed_at::date from onboarding_tasks k2 join onboarding_instances i on i.id = k2.instance_id where i.client_id = p_client and i.status <> 'cancelado' and k2.responsibility = 'agencia' and k2.status <> 'nao_aplicavel' and k2.due_on between t - 60 and t - 1) z;
  r := r || jsonb_build_object('entregas', v);
  r := r || jsonb_build_object('relacionamento', null);
  -- avaliação manual recente (45 dias) substitui o cálculo do critério
  for k, v in select distinct on (criterion) criterion, score from health_assessments where client_id = p_client and created_at > now() - interval '45 days' order by criterion, created_at desc loop
    r := r || jsonb_build_object(k, v, k || '_manual', true); end loop;
  return r;
end $$;

create function app.health_config(org uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select '{"performance":30,"satisfacao":20,"adimplencia":15,"engajamento":10,"entregas":15,"relacionamento":10,"min_coverage":50}'::jsonb || coalesce((select settings -> 'health' from public.organizations where id = org), '{}')
$$;
create function app.health_save(org uuid, p_client uuid) returns void language plpgsql security definer set search_path = public, app as $$
declare c jsonb := app.health_criteria(p_client); w jsonb := app.health_config(org); tot numeric; have numeric; s numeric; cov int; k text;
begin
  select sum((w ->> x)::numeric), sum((w ->> x)::numeric) filter (where c ->> x is not null), sum((w ->> x)::numeric * (c ->> x)::numeric) filter (where c ->> x is not null) into tot, have, s
    from unnest(array['performance','satisfacao','adimplencia','engajamento','entregas','relacionamento']) x;
  cov := round(100 * coalesce(have, 0) / nullif(tot, 0));
  insert into health_scores(organization_id, client_id, score, coverage, detail)
    values (org, p_client, case when coalesce(cov, 0) >= (w ->> 'min_coverage')::int and have > 0 then round(s / have) end, coalesce(cov, 0), c)
  on conflict (client_id, day) do update set score = excluded.score, coverage = excluded.coverage, detail = excluded.detail;
end $$;
create function refresh_health(org uuid, p_client uuid default null) returns void language plpgsql security definer set search_path = public, app as $$
declare c uuid;
begin
  if auth.uid() is not null and not app.has_perm(org, 'success.read') then raise exception 'Você não tem permissão para esta ação.' using errcode = '42501'; end if;
  for c in select id from clients where organization_id = org and deleted_at is null and status in ('ativo','onboarding','pausado') and (p_client is null or id = p_client) loop perform app.health_save(org, c); end loop;
end $$;
create view health_view with (security_invoker = true) as
select c.id, c.organization_id, c.trade_name, c.status, c.niche, c.owner_id, h.score, h.coverage, h.detail, h.day,
  (select p.score from health_scores p where p.client_id = c.id and p.day <= app.today() - 28 order by p.day desc limit 1) previous,
  (select s.score from satisfaction_surveys s where s.client_id = c.id and s.kind = 'nps' and s.status = 'respondida' order by s.answered_at desc nulls last limit 1) nps,
  (select count(*) from client_events e where e.client_id = c.id and e.kind = 'reclamacao' and e.occurred_at > now() - interval '90 days')::int complaints,
  (select count(*) from client_events e where e.client_id = c.id and e.kind = 'upsell' and e.occurred_at > now() - interval '180 days')::int upsell,
  (select count(*) from retention_plans r where r.client_id = c.id and r.status = 'aberto')::int plans
from clients c left join lateral (select * from health_scores x where x.client_id = c.id order by x.day desc limit 1) h on true
where c.deleted_at is null and c.status in ('ativo','onboarding','pausado');

create function performance_rows(org uuid, d_from date, d_to date, f_client uuid default null, f_platform text default null) returns table(client_id uuid, client text, day date, platform text, campaign text, source text, investment numeric, impressions bigint, reach bigint, clicks bigint, leads int, qualified_leads int, appointments int, attendances int, sales int, revenue numeric, updated_at timestamptz)
language sql stable set search_path = public as $$
  select m.client_id, c.trade_name, m.day, m.platform, m.campaign, m.source, m.investment, m.impressions, m.reach, m.clicks, m.leads, m.qualified_leads, m.appointments, m.attendances, m.sales, m.revenue, m.updated_at
  from performance_metrics m join clients c on c.id = m.client_id where m.organization_id = org and c.deleted_at is null and m.day between d_from and d_to and (f_client is null or m.client_id = f_client) and (f_platform is null or m.platform = f_platform) order by m.day
$$;

-- ═════════════ FASE 4: integrações, IA, automações ═════════════
create table integrations (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references organizations(id) on delete cascade,
  provider text not null check (provider in ('openai','anthropic','meta_ads')), status text not null default 'conectado' check (status in ('conectado','erro')),
  config jsonb not null default '{}', secret_enc text not null, last_checked_at timestamptz, last_error text,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique (organization_id, provider));
create table api_tokens (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references organizations(id) on delete cascade,
  name text not null check (length(btrim(name)) between 2 and 80), token_hash text not null unique, hint text not null, scopes text[] not null, last_used_at timestamptz, revoked_at timestamptz,
  created_by uuid default auth.uid(), created_at timestamptz not null default now());
create table webhooks (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references organizations(id) on delete cascade,
  name text not null check (length(btrim(name)) between 2 and 80), url text not null check (url ~ '^https://'), events text[] not null, secret_enc text not null, is_active boolean not null default true,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique (organization_id, id));
create table webhook_deliveries (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null, webhook_id uuid not null, event text not null, payload jsonb not null,
  status text not null default 'pendente' check (status in ('pendente','entregue','falhou')), attempts int not null default 0, next_try_at timestamptz not null default now(), response_code int, error text, created_at timestamptz not null default now(),
  foreign key (organization_id, webhook_id) references webhooks(organization_id, id) on delete cascade);
create index on webhook_deliveries(next_try_at) where status = 'pendente';
create table automations (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references organizations(id) on delete cascade,
  name text not null check (length(btrim(name)) between 2 and 120), trigger_event text not null, conditions jsonb not null default '[]' check (jsonb_typeof(conditions) = 'array'),
  action_type text not null check (action_type in ('criar_tarefa','notificar','enviar_relatorio')), action_config jsonb not null default '{}', is_active boolean not null default true,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique (organization_id, id));
create table automation_runs (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null, automation_id uuid not null, event_id bigint, status text not null check (status in ('ok','ignorada','erro')), detail text, created_at timestamptz not null default now(),
  foreign key (organization_id, automation_id) references automations(organization_id, id) on delete cascade);
create table event_outbox (id bigint generated always as identity primary key, organization_id uuid not null references organizations(id) on delete cascade, event text not null, payload jsonb not null, created_at timestamptz not null default now(), processed_at timestamptz);
create index on event_outbox(id) where processed_at is null;
create table ai_conversations (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references organizations(id) on delete cascade, user_id uuid not null default auth.uid() references profiles(id) on delete cascade,
  title text not null, messages jsonb not null default '[]', created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table ai_usage (organization_id uuid not null references organizations(id) on delete cascade, month text not null, messages int not null default 0, primary key (organization_id, month));
create table meeting_summaries (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null, meeting_id uuid not null, status text not null default 'rascunho' check (status in ('rascunho','aprovado')), content jsonb not null, model text,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique (meeting_id), foreign key (organization_id, meeting_id) references meetings(organization_id, id) on delete cascade);

create function app.emit(org uuid, ev text, data jsonb) returns void language sql security definer set search_path = '' as $$
  insert into public.event_outbox(organization_id, event, payload) select org, ev, data from public.organizations where id = org and not is_demo
$$;
revoke all on function app.emit from public;
create function app.emit_events() returns trigger language plpgsql security definer set search_path = '' as $$
declare cname text; k text;
begin
  if tg_table_name = 'clients' then
    if tg_op = 'INSERT' then perform app.emit(new.organization_id, 'cliente.criado', jsonb_build_object('client_id', new.id, 'cliente', new.trade_name, 'status', new.status));
    elsif new.status <> old.status then perform app.emit(new.organization_id, 'cliente.status', jsonb_build_object('client_id', new.id, 'cliente', new.trade_name, 'status', new.status, 'anterior', old.status)); end if;
    return null;
  end if;
  if tg_table_name = 'opportunities' then
    if tg_op = 'INSERT' then perform app.emit(new.organization_id, 'oportunidade.criada', jsonb_build_object('opportunity_id', new.id, 'empresa', new.company, 'valor', new.monthly_value, 'origem', new.source));
    elsif new.stage_id <> old.stage_id then select kind into k from public.pipeline_stages where id = new.stage_id;
      if k <> 'aberto' then perform app.emit(new.organization_id, 'oportunidade.' || k, jsonb_build_object('opportunity_id', new.id, 'client_id', new.client_id, 'empresa', new.company, 'valor', new.monthly_value, 'motivo', new.lost_reason)); end if; end if;
    return null;
  end if;
  select trade_name into cname from public.clients where id = new.client_id;
  if tg_table_name = 'contracts' and new.status = 'ativo' and (tg_op = 'INSERT' or old.status <> 'ativo') then perform app.emit(new.organization_id, 'contrato.ativado', jsonb_build_object('contract_id', new.id, 'client_id', new.client_id, 'cliente', cname, 'contrato', new.number, 'valor', new.recurring_amount));
  elsif tg_table_name = 'onboarding_instances' and tg_op = 'UPDATE' and new.status = 'concluido' and old.status <> 'concluido' then perform app.emit(new.organization_id, 'onboarding.concluido', jsonb_build_object('client_id', new.client_id, 'cliente', cname));
  elsif tg_table_name = 'meetings' and new.status = 'realizada' and (tg_op = 'INSERT' or old.status <> 'realizada') then perform app.emit(new.organization_id, 'reuniao.realizada', jsonb_build_object('meeting_id', new.id, 'client_id', new.client_id, 'cliente', cname, 'titulo', new.title));
  elsif tg_table_name = 'tasks' and tg_op = 'UPDATE' and new.status = 'concluida' and old.status <> 'concluida' then perform app.emit(new.organization_id, 'tarefa.concluida', jsonb_build_object('task_id', new.id, 'client_id', new.client_id, 'cliente', cname, 'titulo', new.title));
  elsif tg_table_name = 'satisfaction_surveys' and new.status = 'respondida' and (tg_op = 'INSERT' or old.status <> 'respondida') then perform app.emit(new.organization_id, 'pesquisa.respondida', jsonb_build_object('client_id', new.client_id, 'cliente', cname, 'nota', new.score, 'comentario', new.comment)); end if;
  return null;
end $$;
do $$ declare t text; begin foreach t in array array['clients','opportunities','contracts','onboarding_instances','meetings','tasks','satisfaction_surveys'] loop execute format('create trigger zy_emit after insert or update on %I for each row execute function app.emit_events()', t); end loop; end $$;
create function app.alert_emit() returns trigger language plpgsql security definer set search_path = '' as $$
declare u uuid;
begin
  if tg_op = 'INSERT' or (old.status = 'resolvido' and new.status = 'aberto') then
    perform app.emit(new.organization_id, 'alerta.criado', jsonb_build_object('alert_id', new.id, 'tipo', new.kind, 'gravidade', new.severity, 'titulo', new.title, 'client_id', new.client_id));
    if new.severity = 'critico' then
      for u in select m.user_id from public.organization_members m join public.roles r on r.id = m.role_id where m.organization_id = new.organization_id and m.status = 'ativo' and (r.key = 'proprietario' or exists (select 1 from public.role_permissions p where p.role_id = r.id and p.permission = new.permission)) loop
        perform app.notify(new.organization_id, u, new.title, new.body, new.link); end loop;
    end if;
  end if;
  return null;
end $$;
create trigger z_emit after insert or update of status on alerts for each row execute function app.alert_emit();

-- Alertas: cria os novos, reabre os que voltaram e resolve sozinho os que deixaram de valer
create function refresh_alerts(org uuid) returns void language plpgsql security definer set search_path = public, app as $$
declare t date := app.today();
begin
  if auth.uid() is not null and org not in (select app.member_org_ids()) then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtext('alerts:' || org::text));
  create temp table _a on commit drop as
    select 'contrato'::text kind, case when v.effective_status = 'vencido' or v.days_to_end <= 15 then 'critico' else 'atencao' end severity,
      case when v.effective_status = 'vencido' then format('Contrato %s venceu há %s dias', v.number, -v.days_to_end) else format('Contrato %s vence em até %s dias', v.number, w.d) end title, v.client_name body, '/contratos/' || v.id link, v.client_id, 'contracts.read'::text permission, 'contrato:' || v.id || ':' || coalesce(w.d::text, 'vencido') || ':' || v.end_date dedupe_key
    from contracts_view v left join lateral (select min(x::int) d from organizations o, jsonb_array_elements_text(o.settings -> 'contract_alert_days') x where o.id = org and x::int >= v.days_to_end) w on true
    where v.organization_id = org and v.effective_status in ('proximo_vencimento','vencido')
    union all select 'financeiro', case when days_late > 15 then 'critico' else 'atencao' end, format('Recebimento atrasado há mais de %s dias', case when days_late > 15 then 15 when days_late > 5 then 5 else 0 end), coalesce(client_name, description) || ': ' || app.brl(amount), '/financeiro?busca=' || coalesce(client_name, description), client_id, 'finance.read', 'atraso:' || id || ':' || case when days_late > 15 then 15 when days_late > 5 then 5 else 0 end
      from transactions_view where organization_id = org and kind = 'receita' and effective_status = 'atrasado'
    union all select 'financeiro', 'atencao', 'Conta a pagar vencida', description || ': ' || app.brl(amount), '/financeiro', null, 'finance.read', 'pagar:' || id from transactions_view where organization_id = org and kind = 'despesa' and effective_status = 'atrasado'
    union all select 'onboarding', case when overdue > 4 then 'critico' else 'atencao' end, 'Onboarding com tarefas atrasadas', client_name, '/onboarding/' || id, client_id, 'onboarding.read', 'onboarding:' || id || case when overdue > 4 then ':critico' else '' end from onboarding_view where organization_id = org and status = 'em_andamento' and overdue > 0
    union all select 'tarefa', 'atencao', 'Tarefa atrasada', title, '/tarefas?id=' || id, client_id, 'tasks.read', 'tarefa:' || id || ':' || due_on from tasks where organization_id = org and status not in ('concluida','cancelada') and due_on < t
    union all select 'comercial', 'atencao', 'Próxima ação comercial atrasada', o.company || coalesce(': ' || o.next_action, ''), '/pipeline?id=' || o.id, null, 'pipeline.read', 'oportunidade:' || o.id || ':' || o.next_action_on from opportunities o join pipeline_stages s on s.id = o.stage_id where o.organization_id = org and s.kind = 'aberto' and o.next_action_on < t
    union all select 'risco', case when score < 40 then 'critico' else 'atencao' end, case when score < 40 then 'Cliente em situação crítica' else 'Cliente com risco elevado' end, trade_name || ': Health Score abaixo de ' || case when score < 40 then 40 else 60 end, '/clientes/' || id || '?aba=saude', id, 'success.read', 'saude:' || id || case when score < 40 then ':critico' else ':risco' end from health_view where organization_id = org and score < 60;
  update alerts a set status = 'resolvido', closed_at = now() where a.organization_id = org and a.status in ('aberto','ignorado') and not exists (select 1 from _a where _a.dedupe_key = a.dedupe_key);
  insert into alerts(organization_id, kind, severity, title, body, link, client_id, permission, dedupe_key) select org, kind, severity, title, body, link, client_id, permission, dedupe_key from _a
    on conflict (organization_id, dedupe_key) do update set status = 'aberto', closed_at = null, title = excluded.title, body = excluded.body where alerts.status = 'resolvido';
  drop table _a;
end $$;

create table org_jobs (organization_id uuid primary key references organizations(id) on delete cascade, last_daily date, last_weekly date, last_monthly date);

-- ═════════════ FASE 5: portal, planos e marca ═════════════
create table portal_access (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null, user_id uuid not null, client_id uuid not null, created_at timestamptz not null default now(), unique (organization_id, user_id, client_id),
  foreign key (organization_id, user_id) references organization_members(organization_id, user_id) on delete cascade, foreign key (organization_id, client_id) references clients(organization_id, id) on delete cascade);
create table platform_admins (user_id uuid primary key references profiles(id) on delete cascade, created_at timestamptz not null default now());
create table plans (
  key text primary key, name text not null, price_monthly numeric(10,2), max_clients int, max_members int, max_ai_messages int, max_storage_mb int, position int not null default 0, is_active boolean not null default true);
insert into plans values ('interno','Interno',null,null,null,null,null,0,true), ('teste','Teste gratuito',0,5,3,50,500,1,true), ('essencial','Essencial',null,15,5,300,5000,2,true), ('profissional','Profissional',null,50,15,1500,25000,3,true), ('escala','Escala',null,null,null,5000,100000,4,true);
create table subscriptions (
  organization_id uuid primary key references organizations(id) on delete cascade, plan_key text not null references plans(key), status text not null default 'ativa' check (status in ('teste','ativa','suspensa','cancelada')),
  trial_ends_on date, renews_on date, price_monthly numeric(10,2), notes text, updated_at timestamptz not null default now());
insert into subscriptions(organization_id, plan_key) select id, 'interno' from organizations;
insert into platform_admins select created_by from organizations where not is_demo and created_by is not null order by created_at limit 1;

create function app.is_platform_admin() returns boolean language sql stable security definer set search_path = '' as $$ select exists (select 1 from public.platform_admins where user_id = auth.uid()) $$;
create function app.org_blocked(org uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.subscriptions s where s.organization_id = org and (s.status in ('suspensa','cancelada') or (s.status = 'teste' and s.trial_ends_on < app.today())))
$$;
-- Assinatura suspensa ou teste vencido: a empresa fica somente leitura (os dados continuam acessíveis)
create or replace function app.org_ids(perm text) returns setof uuid language sql stable security definer set search_path = '' as $$
  select m.organization_id from public.organization_members m join public.roles r on r.id = m.role_id
  where m.user_id = auth.uid() and m.status = 'ativo' and r.key <> 'cliente_externo'
    and (r.key = 'proprietario' or exists (select 1 from public.role_permissions rp where rp.role_id = m.role_id and rp.permission = perm))
    and (perm like '%.read' or not app.org_blocked(m.organization_id))
$$;
create function app.enforce_limits() returns trigger language plpgsql security definer set search_path = '' as $$
declare lim int; n int; p record;
begin
  select pl.* into p from public.subscriptions s join public.plans pl on pl.key = s.plan_key where s.organization_id = new.organization_id;
  if tg_table_name = 'clients' then
    if tg_op = 'UPDATE' and not (old.deleted_at is not null and new.deleted_at is null) then return new; end if;
    lim := p.max_clients; select count(*) into n from public.clients where organization_id = new.organization_id and deleted_at is null and status not in ('inativo','cancelado');
    if lim is not null and n >= lim and new.status not in ('inativo','cancelado') then raise exception 'O plano % permite até % clientes ativos.', p.name, lim using errcode = '23514'; end if;
  elsif tg_table_name = 'organization_members' then
    if exists (select 1 from public.roles where id = new.role_id and key = 'cliente_externo') then return new; end if;
    lim := p.max_members; select count(*) into n from public.organization_members m join public.roles r on r.id = m.role_id where m.organization_id = new.organization_id and r.key <> 'cliente_externo';
    if lim is not null and n >= lim then raise exception 'O plano % permite até % pessoas na equipe.', p.name, lim using errcode = '23514'; end if;
  else
    lim := p.max_storage_mb; if lim is not null and (select coalesce(sum(size_bytes), 0) + new.size_bytes from public.documents where organization_id = new.organization_id) > lim::bigint * 1048576 then raise exception 'O plano % permite até % MB de arquivos.', p.name, lim using errcode = '23514'; end if;
  end if;
  return new;
end $$;
create trigger b_limits before insert or update of deleted_at on clients for each row execute function app.enforce_limits();
create trigger b_limits before insert on organization_members for each row execute function app.enforce_limits();
create trigger b_limits before insert on documents for each row execute function app.enforce_limits();

create function count_ai_message(org uuid) returns void language plpgsql security definer set search_path = public, app as $$
declare lim int; n int; mm text := to_char(app.today(), 'YYYY-MM');
begin
  if not app.has_perm(org, 'ai.use') then raise exception 'Você não tem permissão para esta ação.' using errcode = '42501'; end if;
  select p.max_ai_messages into lim from subscriptions s join plans p on p.key = s.plan_key where s.organization_id = org;
  insert into ai_usage values (org, mm, 1) on conflict (organization_id, month) do update set messages = ai_usage.messages + 1 returning messages into n;
  if lim is not null and n > lim then raise exception 'O limite mensal de % mensagens de IA do plano foi atingido.', lim using errcode = '23514'; end if;
end $$;

-- Portal: o cliente externo não recebe acesso às tabelas, só ao que esta função devolve
create function app.portal_client_ids() returns setof uuid language sql stable security definer set search_path = '' as $$
  select a.client_id from public.portal_access a join public.organization_members m on m.organization_id = a.organization_id and m.user_id = a.user_id join public.roles r on r.id = m.role_id
  where a.user_id = auth.uid() and m.status = 'ativo' and r.key = 'cliente_externo'
$$;
create function portal_data(org uuid, p_client uuid default null, p_days int default 30) returns jsonb language plpgsql stable security definer set search_path = public, app as $$
declare cid uuid; t date := app.today(); d int := least(greatest(p_days, 7), 180);
begin
  select c.id into cid from clients c where c.organization_id = org and c.deleted_at is null and c.id in (select app.portal_client_ids()) and (p_client is null or c.id = p_client) order by c.trade_name limit 1;
  if cid is null then raise exception 'Nenhum cliente liberado para este acesso.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'clients', (select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.trade_name) order by c.trade_name) from clients c where c.organization_id = org and c.id in (select app.portal_client_ids()) and c.deleted_at is null),
    'client', (select jsonb_build_object('id', c.id, 'name', c.trade_name) from clients c where c.id = cid),
    'performance', coalesce((select jsonb_agg(to_jsonb(z) order by z.day) from (select day, sum(investment) investment, sum(impressions) impressions, sum(clicks) clicks, sum(leads) leads, sum(qualified_leads) qualified_leads, sum(appointments) appointments, sum(attendances) attendances, sum(sales) sales, sum(revenue) revenue from performance_metrics where client_id = cid and day between t - d and t group by day) z), '[]'),
    'targets', coalesce((select jsonb_object_agg(metric, target) from performance_targets where client_id = cid), '{}'),
    'meetings', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'title', title, 'starts_at', starts_at, 'url', meeting_url) order by starts_at) from meetings where client_id = cid and status = 'agendada' and starts_at > now() - interval '2 hours'), '[]'),
    'tasks', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'title', k.title, 'stage', k.stage, 'due_on', k.due_on, 'status', k.status) order by k.stage_position, k.position) from onboarding_tasks k join onboarding_instances i on i.id = k.instance_id where i.client_id = cid and i.status = 'em_andamento' and k.responsibility = 'cliente' and k.status <> 'nao_aplicavel'), '[]'),
    'documents', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'size', size_bytes, 'created_at', created_at) order by created_at desc) from documents where client_id = cid and shared_with_client and category <> 'logo'), '[]'));
end $$;
create function portal_complete_task(org uuid, p_task uuid, p_done boolean) returns void language plpgsql security definer set search_path = public, app as $$
begin
  update onboarding_tasks k set status = case when p_done then 'concluida' else 'pendente' end from onboarding_instances i where k.id = p_task and i.id = k.instance_id and k.organization_id = org and i.client_id in (select app.portal_client_ids()) and k.responsibility = 'cliente' and k.status in ('pendente','em_andamento','concluida');
  if not found then raise exception 'Tarefa não encontrada.' using errcode = '42501'; end if;
end $$;
create policy portal on documents for select to authenticated using (shared_with_client and category <> 'logo' and client_id in (select app.portal_client_ids()));

-- Cliente externo não enxerga equipe, funções nem outros perfis
create function app.staff_org_ids() returns setof uuid language sql stable security definer set search_path = '' as $$
  select m.organization_id from public.organization_members m join public.roles r on r.id = m.role_id where m.user_id = auth.uid() and m.status = 'ativo' and r.key <> 'cliente_externo'
$$;
drop policy sel on roles; create policy sel on roles for select to authenticated using (organization_id in (select app.staff_org_ids()) or id in (select role_id from organization_members where user_id = auth.uid()));
drop policy sel on role_permissions; create policy sel on role_permissions for select to authenticated using (organization_id in (select app.staff_org_ids()));
drop policy sel on organization_members; create policy sel on organization_members for select to authenticated using (organization_id in (select app.staff_org_ids()) or user_id = auth.uid());

-- Administração da plataforma
create function platform_overview() returns jsonb language plpgsql stable security definer set search_path = public, app as $$
begin
  if not app.is_platform_admin() then raise exception 'Acesso restrito à administração da plataforma.' using errcode = '42501'; end if;
  return jsonb_build_object('plans', (select jsonb_agg(to_jsonb(p) order by position) from plans p),
    'orgs', (select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name, 'is_demo', o.is_demo, 'created_at', o.created_at, 'plan_key', s.plan_key, 'plan', p.name, 'status', s.status, 'trial_ends_on', s.trial_ends_on, 'renews_on', s.renews_on, 'price_monthly', coalesce(s.price_monthly, p.price_monthly), 'notes', s.notes,
      'owner', (select pr.email from organization_members m join roles r on r.id = m.role_id join profiles pr on pr.id = m.user_id where m.organization_id = o.id and r.key = 'proprietario' order by m.created_at limit 1),
      'clients', (select count(*) from clients c where c.organization_id = o.id and c.deleted_at is null), 'members', (select count(*) from organization_members m where m.organization_id = o.id),
      'storage', (select coalesce(sum(size_bytes), 0) from documents d where d.organization_id = o.id), 'ai', (select coalesce(sum(messages), 0) from ai_usage u where u.organization_id = o.id and u.month = to_char(app.today(), 'YYYY-MM'))) order by o.created_at)
      from organizations o join subscriptions s on s.organization_id = o.id join plans p on p.key = s.plan_key));
end $$;
create function platform_set_subscription(org uuid, p jsonb) returns void language plpgsql security definer set search_path = public, app as $$
begin
  if not app.is_platform_admin() then raise exception 'Acesso restrito à administração da plataforma.' using errcode = '42501'; end if;
  update subscriptions set plan_key = p ->> 'plan_key', status = p ->> 'status', trial_ends_on = (p ->> 'trial_ends_on')::date, renews_on = (p ->> 'renews_on')::date, price_monthly = (p ->> 'price_monthly')::numeric, notes = p ->> 'notes', updated_at = now() where organization_id = org;
end $$;
create function platform_set_plan(p jsonb) returns void language plpgsql security definer set search_path = public, app as $$
begin
  if not app.is_platform_admin() then raise exception 'Acesso restrito à administração da plataforma.' using errcode = '42501'; end if;
  update plans set name = p ->> 'name', price_monthly = (p ->> 'price_monthly')::numeric, max_clients = (p ->> 'max_clients')::int, max_members = (p ->> 'max_members')::int, max_ai_messages = (p ->> 'max_ai_messages')::int, max_storage_mb = (p ->> 'max_storage_mb')::int where key = p ->> 'key' and key <> 'interno';
end $$;

-- Criação de empresa passa a usar as permissões padrão, o conteúdo inicial e a assinatura
create or replace function create_organization(p_name text, p_demo boolean default false) returns uuid language plpgsql security definer set search_path = public, app as $$
declare org uuid; tpl uuid; uid uuid := auth.uid(); adm boolean := app.is_platform_admin(); first boolean;
begin
  if uid is null then raise exception 'Não autenticado.' using errcode = '42501'; end if;
  first := not exists (select 1 from organizations);
  if exists (select 1 from organization_members where user_id = uid) and not exists (select 1 from app.owner_org_ids()) then raise exception 'Somente proprietários podem criar empresas.' using errcode = '42501'; end if;
  if (select count(*) from app.owner_org_ids()) >= (case when adm then 200 else 3 end) then raise exception 'Limite de empresas atingido.' using errcode = '23514'; end if;
  insert into organizations(name, is_demo, created_by) values (p_name, p_demo, uid) returning id into org;
  if first and not p_demo then insert into platform_admins values (uid) on conflict do nothing; adm := true; end if;
  insert into subscriptions(organization_id, plan_key, status, trial_ends_on) select org, case when adm or p_demo then 'interno' else 'teste' end, case when adm or p_demo then 'ativa' else 'teste' end, case when adm or p_demo then null else app.today() + 14 end;
  insert into roles(organization_id, key, name, description, position) values
    (org,'proprietario','Proprietário','Acesso total, inclusive equipe e exclusões',1),(org,'administrador','Administrador','Gestão completa, exceto alterar proprietários',2),(org,'financeiro','Financeiro','Financeiro, contratos e documentos',3),
    (org,'comercial','Comercial','Pipeline, clientes, contratos e reuniões',4),(org,'gestor_trafego','Gestor de tráfego','Operação e performance, sem valores de contrato',5),(org,'customer_success','Customer Success','Relacionamento, saúde, onboarding e reuniões',6),
    (org,'colaborador','Colaborador','Consulta, tarefas e onboarding',7),(org,'cliente_externo','Cliente externo','Só o portal do próprio cliente',8);
  insert into role_permissions(organization_id, role_id, permission) select org, r.id, d.permission from roles r join app.role_defaults d on d.role_key = r.key where r.organization_id = org;
  insert into organization_members(organization_id, user_id, role_id) values (org, uid, (select id from roles where organization_id = org and key = 'proprietario'));
  perform app.seed_org(org);
  insert into onboarding_templates(organization_id, name, description) values (org, 'Onboarding padrão — gestão de tráfego', 'Seis etapas, do contrato assinado à ativação das campanhas') returning id into tpl;
  insert into onboarding_steps(organization_id, template_id, stage, stage_position, title, position, due_offset_days, responsibility, priority)
  select org, tpl, s.stage, s.sp, ltrim(x.title, '*'), x.ord, s.due, case when x.title like '*%' then 'cliente' else 'agencia' end, s.prio
  from (values
    ('Comercial',1,2,'alta',array['Proposta aprovada','Contrato enviado','*Contrato assinado','*Primeiro pagamento confirmado']),
    ('Briefing',2,5,'alta',array['*Dados empresariais','*Objetivos','*Público-alvo','*Diferenciais','*Histórico de campanhas','*Metas comerciais']),
    ('Acessos',3,7,'alta',array['*Meta Business Manager','*Contas de anúncios','*Google Ads','*Google Analytics','*Google Tag Manager','*CRM','*Site','*Domínio','*WhatsApp Business','*Ferramentas complementares']),
    ('Estrutura técnica',4,12,'media',array['Auditoria de contas','Auditoria de tracking','Validação de eventos','Pixel','Conversion API','GTM','GA4','UTMs','Integração com CRM','Testes de conversão']),
    ('Estratégia',5,16,'media',array['Planejamento de mídia','Distribuição de orçamento','Definição de KPIs','Estrutura de campanhas','Planejamento de criativos','*Aprovação estratégica']),
    ('Ativação',6,21,'media',array['Reunião de kickoff','Publicação das campanhas','Validação das campanhas','Monitoramento inicial','Encerramento do onboarding'])) s(stage, sp, due, prio, items) cross join lateral unnest(s.items) with ordinality x(title, ord);
  return org;
end $$;

-- ═════════════ Clientes de teste (para conferir o MRR) ═════════════
alter table clients add column is_test boolean not null default false;
create function create_test_clients(org uuid) returns void language plpgsql set search_path = public, app as $$
declare t date := app.today(); m date := date_trunc('month', app.today())::date; c uuid; k uuid;
begin
  if org not in (select app.owner_org_ids()) then raise exception 'Somente o proprietário pode criar clientes de teste.' using errcode = '42501'; end if;
  if exists (select 1 from clients where organization_id = org and is_test and deleted_at is null) then raise exception 'Os clientes de teste já existem.' using errcode = '23514'; end if;
  -- 1) mensal simples: R$ 3.000
  insert into clients(organization_id, trade_name, niche, status, relationship_start, media_budget_monthly, media_budget_by_platform, is_test, owner_id) values (org, '[TESTE] Clínica Mensal', 'Saúde', 'ativo', (m - interval '8 months')::date, 10000, '{"meta":7000,"google":3000}', true, auth.uid()) returning id into c;
  insert into contracts(organization_id, client_id, number, status, start_date, recurring_amount, due_day) values (org, c, '', 'ativo', (m - interval '8 months')::date, 3000, 10);
  -- 2) trimestral de R$ 4.500 = R$ 1.500 por mês
  insert into clients(organization_id, trade_name, niche, status, relationship_start, media_budget_monthly, media_budget_by_platform, is_test, owner_id) values (org, '[TESTE] Loja Trimestral', 'E-commerce', 'ativo', (m - interval '6 months')::date, 5000, '{"meta":5000}', true, auth.uid()) returning id into c;
  insert into contracts(organization_id, client_id, number, status, start_date, end_date, recurring_amount, billing_interval_months, due_day) values (org, c, '', 'ativo', (m - interval '6 months')::date, t + 50, 4500, 3, 5);
  -- 3) reajuste de R$ 2.000 para R$ 2.500 há dois meses
  insert into clients(organization_id, trade_name, niche, status, relationship_start, media_budget_monthly, is_test, owner_id) values (org, '[TESTE] Imobiliária Reajuste', 'Imobiliário', 'ativo', (m - interval '10 months')::date, 8000, true, auth.uid()) returning id into c;
  insert into contracts(organization_id, client_id, number, status, start_date, recurring_amount, due_day) values (org, c, '', 'ativo', (m - interval '10 months')::date, 2000, 15) returning id into k;
  update contracts set recurring_amount = 2500, change_effective_on = (m - interval '2 months')::date, change_kind = 'reajuste', change_note = 'Reajuste de teste' where id = k;
  -- 4) cancelado no mês passado: R$ 1.800 que saíram do MRR
  insert into clients(organization_id, trade_name, niche, status, relationship_start, ended_on, cancel_reason, is_test, owner_id) values (org, '[TESTE] Academia Cancelada', 'Fitness', 'cancelado', (m - interval '7 months')::date, (m - interval '1 month')::date + 14, 'Teste de churn', true, auth.uid()) returning id into c;
  insert into contracts(organization_id, client_id, number, status, start_date, terminated_on, termination_reason, recurring_amount) values (org, c, '', 'cancelado', (m - interval '7 months')::date, (m - interval '1 month')::date + 14, 'Teste de churn', 1800);
end $$;
create function delete_test_clients(org uuid) returns text[] language plpgsql security definer set search_path = public, app as $$
declare files text[];
begin
  if org not in (select app.owner_org_ids()) then raise exception 'Somente o proprietário pode excluir clientes de teste.' using errcode = '42501'; end if;
  select coalesce(array_agg(d.storage_path), '{}') into files from documents d join clients c on c.id = d.client_id where c.organization_id = org and c.is_test;
  perform set_config('app.purging', 'on', true); delete from clients where organization_id = org and is_test; perform set_config('app.purging', '', true);
  return files;
end $$;

-- ───────────── Segurança ─────────────
do $$ declare r record; begin
  for r in select * from (values
    ('media_budgets','performance.read','performance.write','performance.write','performance.write',true), ('performance_metrics','performance.read','performance.write','performance.write','performance.write',false), ('performance_targets','performance.read','performance.write','performance.write','performance.write',true),
    ('satisfaction_surveys','success.read','success.write',null,'success.write',true), ('health_assessments','success.read','success.write',null,'success.write',false), ('health_scores','success.read',null,null,null,false), ('retention_plans','success.read','success.write','success.write','success.write',true),
    ('webhook_deliveries','automations.manage',null,null,null,false), ('automations','automations.manage','automations.manage','automations.manage','automations.manage',true), ('automation_runs','automations.manage',null,null,null,false),
    ('meeting_summaries','meetings.read','meetings.write','meetings.write','meetings.write',false), ('portal_access','team.manage','team.manage',null,'team.manage',true)
  ) v(t, s, i, u, d, a) loop perform app.std_rls(r.t, r.s, r.i, r.u, r.d); if r.u is not null or r.a then perform app.std_triggers(r.t, r.a); end if; end loop;
end $$;
-- Segredos: colunas cifradas nem sequer são legíveis pelo papel do usuário
do $$ declare r record; begin
  for r in select * from (values ('integrations','integrations.manage'), ('api_tokens','integrations.manage'), ('webhooks','automations.manage')) v(t, p) loop
    perform app.std_rls(r.t, r.p, r.p, r.p, r.p); execute format('revoke select on %I from authenticated', r.t); perform app.std_triggers(r.t); end loop; end $$;
grant select (id, organization_id, provider, status, config, last_checked_at, last_error, created_at, updated_at) on integrations to authenticated;
grant select (id, organization_id, name, hint, scopes, last_used_at, revoked_at, created_by, created_at) on api_tokens to authenticated;
grant select (id, organization_id, name, url, events, is_active, created_by, created_at, updated_at) on webhooks to authenticated;
-- Quem usa IA precisa saber se há provedor, sem ver a configuração
create function ai_status(org uuid) returns jsonb language sql stable security definer set search_path = public, app as $$
  select jsonb_build_object('ready', exists (select 1 from integrations where organization_id = org and provider in ('openai','anthropic')), 'used', coalesce((select messages from ai_usage where organization_id = org and month = to_char(app.today(), 'YYYY-MM')), 0), 'limit', (select p.max_ai_messages from subscriptions s join plans p on p.key = s.plan_key where s.organization_id = org)) where org in (select app.org_ids('ai.use'))
$$;

alter table alerts enable row level security; grant select, update (status, closed_at) on alerts to authenticated;
create policy sel on alerts for select to authenticated using (exists (select 1 from app.org_ids(permission) x where x = organization_id));
create policy upd on alerts for update to authenticated using (exists (select 1 from app.org_ids(permission) x where x = organization_id)) with check (status in ('aberto','ignorado'));
alter table notifications enable row level security; grant select, update (read_at) on notifications to authenticated;
create policy own on notifications for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
alter table ai_conversations enable row level security; grant select, insert, update, delete on ai_conversations to authenticated;
create policy own on ai_conversations for all to authenticated using (user_id = auth.uid() and organization_id in (select app.org_ids('ai.use'))) with check (user_id = auth.uid() and organization_id in (select app.org_ids('ai.use')));
alter table subscriptions enable row level security; grant select (organization_id, plan_key, status, trial_ends_on, renews_on) on subscriptions to authenticated;
create policy sel on subscriptions for select to authenticated using (organization_id in (select app.staff_org_ids()));
alter table plans enable row level security; grant select on plans to authenticated; create policy sel on plans for select to authenticated using (true);
alter table ai_usage enable row level security; alter table event_outbox enable row level security; alter table org_jobs enable row level security; alter table platform_admins enable row level security;
grant select on health_view to authenticated, solarius_system;

revoke all on all functions in schema public from public;
grant execute on function refresh_health, performance_rows, refresh_alerts, count_ai_message, portal_data, portal_complete_task, platform_overview, platform_set_subscription, platform_set_plan, create_test_clients, delete_test_clients, ai_status, create_organization to authenticated;
revoke all on all functions in schema app from public;
grant execute on function app.staff_org_ids, app.portal_client_ids, app.is_platform_admin, app.org_blocked, app.health_config, app.today, app.has_perm to authenticated;
grant execute on all functions in schema public, app to solarius_system;
revoke all on function member_org_count(uuid) from authenticated;
