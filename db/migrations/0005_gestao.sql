-- ═════════════ FASE 2: financeiro, tarefas, horas e pipeline ═════════════
-- Papel do sistema (rotinas agendadas, webhooks, API). Só o backend o assume, nunca a partir de dados do usuário.
do $$ begin if not exists (select from pg_roles where rolname = 'solarius_system') then create role solarius_system nologin bypassrls; end if; end $$;
grant solarius_system to solarius_app;
grant usage on schema public, app, auth to solarius_system;
grant select, insert, update, delete on all tables in schema public to solarius_system;
grant usage on all sequences in schema public to solarius_system;
alter default privileges in schema public grant select, insert, update, delete on tables to solarius_system;
alter default privileges in schema public grant usage on sequences to solarius_system;
grant execute on all functions in schema public, app to solarius_system;
grant execute on function auth.uid() to solarius_system;

-- Padrão de políticas para novas tabelas
create function app.std_rls(t text, sel text, ins text, upd text, del text) returns void language plpgsql set search_path = public as $$
begin
  execute format('alter table %I enable row level security', t);
  execute format('grant select on %I to authenticated', t);
  execute format('create policy sel on %I for select to authenticated using (organization_id in (select app.org_ids(%L)))', t, sel);
  if ins is not null then execute format('grant insert on %I to authenticated', t);
    execute format('create policy ins on %I for insert to authenticated with check (organization_id in (select app.org_ids(%L)))', t, ins); end if;
  if upd is not null then execute format('grant update on %I to authenticated', t);
    execute format('create policy upd on %I for update to authenticated using (organization_id in (select app.org_ids(%L))) with check (organization_id in (select app.org_ids(%L)))', t, upd, upd); end if;
  if del is not null then execute format('grant delete on %I to authenticated', t);
    execute format('create policy del on %I for delete to authenticated using (organization_id in (select app.org_ids(%L)))', t, del); end if;
end $$;
create function app.std_triggers(t text, audited boolean default true) returns void language plpgsql set search_path = public as $$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = t and column_name = 'updated_at') then
    execute format('create trigger touch before update on %I for each row execute function app.touch()', t); end if;
  execute format('create trigger lock_org before update on %I for each row execute function app.lock_org()', t);
  if audited then execute format('create trigger zz_audit after insert or update or delete on %I for each row execute function app.audit()', t); end if;
end $$;
revoke all on function app.std_rls, app.std_triggers from public;

insert into permissions(key, module, label, position) values
  ('finance.read','Financeiro','Ver financeiro, DRE e rentabilidade',100),
  ('finance.write','Financeiro','Lançar e editar no financeiro',101),
  ('tasks.read','Tarefas','Ver tarefas, projetos e horas',110),
  ('tasks.write','Tarefas','Criar tarefas e registrar horas',111),
  ('pipeline.read','Comercial','Ver pipeline e propostas',120),
  ('pipeline.write','Comercial','Editar pipeline e propostas',121),
  ('performance.read','Performance','Ver performance de mídia',130),
  ('performance.write','Performance','Lançar e importar performance',131),
  ('success.read','Customer Success','Ver Health Score e pesquisas',140),
  ('success.write','Customer Success','Avaliar clientes e enviar pesquisas',141),
  ('ai.use','Inteligência','Usar o assistente de IA',150),
  ('automations.manage','Inteligência','Gerenciar automações e webhooks',160),
  ('integrations.manage','Sistema','Gerenciar integrações e chaves de API',170);

-- Permissões padrão por função: usadas em empresas novas e aplicadas às existentes
create table app.role_defaults (role_key text, permission text references permissions(key) on delete cascade, primary key (role_key, permission));
insert into app.role_defaults select 'administrador', key from permissions;
insert into app.role_defaults select r, unnest(p) from (values
  ('financeiro', array['clients.read','contracts.read','contracts.write','services.read','documents.read','documents.write','audit.read','finance.read','finance.write','tasks.read','tasks.write','ai.use']),
  ('comercial', array['clients.read','clients.write','contracts.read','contracts.write','services.read','onboarding.read','meetings.read','meetings.write','documents.read','documents.write','pipeline.read','pipeline.write','tasks.read','tasks.write','ai.use']),
  ('gestor_trafego', array['clients.read','clients.write','services.read','onboarding.read','onboarding.write','meetings.read','meetings.write','documents.read','documents.write','tasks.read','tasks.write','performance.read','performance.write','success.read','ai.use']),
  ('customer_success', array['clients.read','clients.write','services.read','onboarding.read','onboarding.write','meetings.read','meetings.write','documents.read','documents.write','tasks.read','tasks.write','performance.read','success.read','success.write','ai.use']),
  ('colaborador', array['clients.read','services.read','onboarding.read','onboarding.write','meetings.read','documents.read','tasks.read','tasks.write'])) v(r, p);
insert into role_permissions(organization_id, role_id, permission)
  select r.organization_id, r.id, d.permission from roles r join app.role_defaults d on d.role_key = r.key join permissions p on p.key = d.permission and p.position >= 100 on conflict do nothing;

-- Auditoria: rótulos dos novos registros; segredos nunca entram no histórico
create or replace function app.audit() returns trigger language plpgsql security definer set search_path = '' as $$
declare o jsonb; n jsonb; diff jsonb := '{}'; org uuid; label text; k text; r jsonb;
begin
  if tg_op <> 'INSERT' then o := to_jsonb(old) - 'secret_enc' - 'token_hash'; end if;
  if tg_op <> 'DELETE' then n := to_jsonb(new) - 'secret_enc' - 'token_hash'; end if;
  r := coalesce(n, o);
  org := case when tg_table_name = 'organizations' then r ->> 'id' else r ->> 'organization_id' end;
  if not exists (select 1 from public.organizations where id = org) then return null; end if;
  if tg_op = 'UPDATE' then
    for k in select jsonb_object_keys(n) loop
      if k not in ('updated_at','change_effective_on','change_kind','change_note','position','stage_changed_at') and n -> k is distinct from o -> k then
        diff := diff || jsonb_build_object(k, jsonb_build_array(o -> k, n -> k));
      end if;
    end loop;
    if diff = '{}' then return null; end if;
  end if;
  label := coalesce(r ->> 'trade_name', r ->> 'title', r ->> 'number', r ->> 'company', r ->> 'name', r ->> 'description', r ->> 'permission', r ->> 'provider');
  insert into public.audit_logs(organization_id, actor_id, action, entity, entity_id, entity_label, changes)
  values (org, auth.uid(), case tg_op when 'INSERT' then 'criou' when 'UPDATE' then 'editou' else 'excluiu' end, tg_table_name, (r ->> 'id')::uuid, left(label, 200), diff);
  return null;
end $$;

-- ───────────── Financeiro ─────────────
create table cost_centers (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references organizations(id) on delete cascade,
  name text not null check (length(btrim(name)) between 2 and 80), is_active boolean not null default true, created_at timestamptz not null default now(),
  unique (organization_id, id), unique (organization_id, name));

create table financial_categories (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references organizations(id) on delete cascade,
  name text not null check (length(btrim(name)) between 2 and 80),
  kind text not null check (kind in ('receita','despesa')),
  -- verba_midia: dinheiro do cliente que transita pela conta. Nunca entra em receita, custo ou DRE.
  dre_group text not null check (dre_group in ('receita_recorrente','receita_avulsa','impostos','terceiros','comissoes','custo_variavel','folha','pro_labore','ferramentas','despesa_fixa','marketing_vendas','nao_operacional','verba_midia')),
  is_active boolean not null default true, created_at timestamptz not null default now(),
  unique (organization_id, id), unique (organization_id, kind, name),
  check (case when dre_group in ('receita_recorrente','receita_avulsa') then kind = 'receita' when dre_group in ('nao_operacional','verba_midia') then true else kind = 'despesa' end));

create table recurring_transactions (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references organizations(id) on delete cascade,
  kind text not null check (kind in ('receita','despesa')), description text not null check (length(btrim(description)) between 2 and 200),
  category_id uuid not null, cost_center_id uuid, client_id uuid, supplier text,
  amount numeric(14,2) not null check (amount > 0), due_day int not null default 10 check (due_day between 1 and 31),
  interval_months int not null default 1 check (interval_months in (1,2,3,6,12)),
  starts_on date not null default app.today(), ends_on date, is_active boolean not null default true,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id), check (ends_on is null or ends_on >= starts_on),
  foreign key (organization_id, category_id) references financial_categories(organization_id, id),
  foreign key (organization_id, cost_center_id) references cost_centers(organization_id, id) on delete set null (cost_center_id),
  foreign key (organization_id, client_id) references clients(organization_id, id) on delete cascade);

create table financial_transactions (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references organizations(id) on delete cascade,
  kind text not null check (kind in ('receita','despesa')), description text not null check (length(btrim(description)) between 2 and 200),
  category_id uuid not null, cost_center_id uuid, client_id uuid, contract_id uuid, recurring_id uuid, supplier text,
  amount numeric(14,2) not null check (amount > 0),
  competence_on date not null, due_on date not null, spread_months int not null default 1 check (spread_months between 1 and 36),
  status text not null default 'aberto' check (status in ('aberto','pago','cancelado')),
  paid_on date, paid_amount numeric(14,2) check (paid_amount >= 0),
  payment_method text check (payment_method in ('pix','boleto','cartao','transferencia','outro')),
  reconciled_at timestamptz, notes text,
  auto_key text, created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id), unique (organization_id, auto_key),
  check ((status = 'pago') = (paid_on is not null)), check (reconciled_at is null or status = 'pago'),
  foreign key (organization_id, category_id) references financial_categories(organization_id, id),
  foreign key (organization_id, cost_center_id) references cost_centers(organization_id, id) on delete set null (cost_center_id),
  foreign key (organization_id, client_id) references clients(organization_id, id) on delete cascade,
  foreign key (organization_id, contract_id) references contracts(organization_id, id) on delete set null (contract_id),
  foreign key (organization_id, recurring_id) references recurring_transactions(organization_id, id) on delete set null (recurring_id));
create index on financial_transactions(organization_id, competence_on);
create index on financial_transactions(organization_id, due_on) where status = 'aberto';
create index on financial_transactions(organization_id, paid_on) where status = 'pago';
create index on financial_transactions(client_id);

create table cost_allocations (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null, transaction_id uuid not null, client_id uuid not null,
  pct numeric(6,3) not null check (pct > 0 and pct <= 100), created_at timestamptz not null default now(),
  unique (transaction_id, client_id),
  foreign key (organization_id, transaction_id) references financial_transactions(organization_id, id) on delete cascade,
  foreign key (organization_id, client_id) references clients(organization_id, id) on delete cascade);

create table member_costs (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null, user_id uuid not null,
  hourly_cost numeric(10,2) not null check (hourly_cost >= 0), updated_at timestamptz not null default now(),
  unique (organization_id, user_id), foreign key (organization_id, user_id) references organization_members(organization_id, user_id) on delete cascade);
alter table organization_members add column weekly_hours numeric(5,2) not null default 40 check (weekly_hours between 0 and 80);

create function app.finance_before() returns trigger language plpgsql set search_path = '' as $$
declare k text;
begin
  select kind into k from public.financial_categories where id = new.category_id and organization_id = new.organization_id;
  if k is distinct from new.kind then raise exception 'A categoria não corresponde ao tipo do lançamento.' using errcode = '23514'; end if;
  if tg_table_name = 'financial_transactions' then
    if new.status = 'pago' then new.paid_on := coalesce(new.paid_on, app.today()); new.paid_amount := coalesce(new.paid_amount, new.amount);
    else new.paid_on := null; new.paid_amount := null; new.reconciled_at := null; end if;
    if new.contract_id is not null and new.client_id is null then select client_id into new.client_id from public.contracts where id = new.contract_id; end if;
  end if;
  return new;
end $$;
create trigger a_rules before insert or update on financial_transactions for each row execute function app.finance_before();
create trigger a_rules before insert or update on recurring_transactions for each row execute function app.finance_before();
create function app.allocation_check() returns trigger language plpgsql set search_path = '' as $$
begin
  if (select sum(pct) from public.cost_allocations where transaction_id = new.transaction_id) > 100 then raise exception 'O rateio passa de 100%%.' using errcode = '23514'; end if;
  return null;
end $$;
create trigger z_check after insert or update on cost_allocations for each row execute function app.allocation_check();

-- ───────────── Projetos, tarefas e horas ─────────────
create table projects (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references organizations(id) on delete cascade,
  client_id uuid, name text not null check (length(btrim(name)) between 2 and 160), description text,
  status text not null default 'ativo' check (status in ('planejado','ativo','pausado','concluido','cancelado')),
  owner_id uuid, starts_on date, due_on date, budget_hours numeric(8,2) check (budget_hours >= 0),
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id), check (due_on is null or starts_on is null or due_on >= starts_on),
  foreign key (organization_id, client_id) references clients(organization_id, id) on delete cascade,
  foreign key (organization_id, owner_id) references organization_members(organization_id, user_id) on delete set null (owner_id));

create table tasks (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references organizations(id) on delete cascade,
  client_id uuid, project_id uuid, parent_id uuid, service_id uuid, meeting_id uuid,
  title text not null check (length(btrim(title)) between 2 and 200), description text,
  status text not null default 'a_fazer' check (status in ('a_fazer','em_andamento','em_revisao','concluida','cancelada')),
  priority text not null default 'media' check (priority in ('baixa','media','alta','urgente')),
  assignee_id uuid, due_on date, estimated_hours numeric(7,2) check (estimated_hours >= 0),
  recurrence text not null default 'nenhuma' check (recurrence in ('nenhuma','semanal','quinzenal','mensal')),
  needs_approval boolean not null default false, approved_by uuid, approved_at timestamptz,
  out_of_scope boolean not null default false, depends_on uuid[] not null default '{}',
  completed_at timestamptz, next_id uuid,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id), check (parent_id is null or parent_id <> id), check (recurrence = 'nenhuma' or due_on is not null),
  foreign key (organization_id, client_id) references clients(organization_id, id) on delete cascade,
  foreign key (organization_id, project_id) references projects(organization_id, id) on delete set null (project_id),
  foreign key (organization_id, parent_id) references tasks(organization_id, id) on delete cascade,
  foreign key (organization_id, service_id) references services(organization_id, id) on delete set null (service_id),
  foreign key (organization_id, meeting_id) references meetings(organization_id, id) on delete set null (meeting_id),
  foreign key (organization_id, assignee_id) references organization_members(organization_id, user_id) on delete set null (assignee_id));
create index on tasks(organization_id, status, due_on); create index on tasks(client_id); create index on tasks(parent_id);

create table work_comments (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null, task_id uuid not null,
  body text not null check (length(btrim(body)) between 1 and 4000), created_by uuid default auth.uid(), created_at timestamptz not null default now(),
  foreign key (organization_id, task_id) references tasks(organization_id, id) on delete cascade);
create index on work_comments(task_id);

create table time_entries (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null, user_id uuid not null default auth.uid(),
  task_id uuid, project_id uuid, client_id uuid, service_id uuid,
  worked_on date not null default app.today() check (worked_on >= date '2015-01-01'), minutes int not null check (minutes between 1 and 1440), description text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique (organization_id, id),
  foreign key (organization_id, user_id) references organization_members(organization_id, user_id) on delete cascade,
  foreign key (organization_id, task_id) references tasks(organization_id, id) on delete set null (task_id),
  foreign key (organization_id, project_id) references projects(organization_id, id) on delete set null (project_id),
  foreign key (organization_id, client_id) references clients(organization_id, id) on delete cascade,
  foreign key (organization_id, service_id) references services(organization_id, id) on delete set null (service_id));
create index on time_entries(organization_id, worked_on);
-- Custo da hora congelado no lançamento e visível só para quem vê o financeiro
create table time_entry_costs (time_entry_id uuid primary key, organization_id uuid not null, hourly_cost numeric(10,2) not null,
  foreign key (organization_id, time_entry_id) references time_entries(organization_id, id) on delete cascade);

create function app.time_before() returns trigger language plpgsql security definer set search_path = '' as $$
declare t record;
begin
  if new.worked_on > app.today() then raise exception 'Não é possível lançar horas em data futura.' using errcode = '23514'; end if;
  if new.task_id is not null then
    select client_id, project_id, service_id into t from public.tasks where id = new.task_id and organization_id = new.organization_id;
    new.client_id := coalesce(t.client_id, new.client_id); new.project_id := coalesce(t.project_id, new.project_id); new.service_id := coalesce(new.service_id, t.service_id);
  end if;
  if new.client_id is null and new.project_id is not null then select client_id into new.client_id from public.projects where id = new.project_id and organization_id = new.organization_id; end if;
  return new;
end $$;
create trigger a_rules before insert or update on time_entries for each row execute function app.time_before();
create function app.time_after() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.time_entry_costs(time_entry_id, organization_id, hourly_cost)
    select new.id, new.organization_id, c.hourly_cost from public.member_costs c where c.organization_id = new.organization_id and c.user_id = new.user_id on conflict do nothing;
  return null;
end $$;
create trigger z_cost after insert on time_entries for each row execute function app.time_after();

create function app.tasks_before() returns trigger language plpgsql set search_path = '' as $$
declare pending text; p record;
begin
  if new.parent_id is not null then
    select client_id, project_id, parent_id into p from public.tasks where id = new.parent_id and organization_id = new.organization_id;
    if p.parent_id is not null then raise exception 'Subtarefas têm só um nível.' using errcode = '23514'; end if;
    new.client_id := p.client_id; new.project_id := p.project_id;
  end if;
  if new.project_id is not null and new.client_id is null then select client_id into new.client_id from public.projects where id = new.project_id and organization_id = new.organization_id; end if;
  if cardinality(new.depends_on) > 0 then
    if (select count(*) from public.tasks t where t.id = any(new.depends_on) and t.organization_id = new.organization_id) <> (select count(distinct x) from unnest(new.depends_on) x) then raise exception 'Dependência inválida.' using errcode = '23514'; end if;
    if new.id = any(new.depends_on) or exists (with recursive up(id) as (select unnest(new.depends_on) union select unnest(t.depends_on) from public.tasks t join up on up.id = t.id) select 1 from up where id = new.id) then
      raise exception 'Essa dependência criaria um ciclo entre tarefas.' using errcode = '23514'; end if;
  end if;
  if tg_op = 'UPDATE' and new.approved_at is distinct from old.approved_at and coalesce(current_setting('app.approving', true), '') <> 'on' then new.approved_at := old.approved_at; new.approved_by := old.approved_by; end if;
  if tg_op = 'INSERT' then new.approved_at := null; new.approved_by := null; end if;
  if new.status = 'concluida' then
    if tg_op = 'INSERT' or old.status <> 'concluida' then
      select string_agg(t.title, ', ') into pending from public.tasks t where (t.id = any(new.depends_on) or t.parent_id = new.id) and t.status not in ('concluida','cancelada');
      if pending is not null then raise exception 'Conclua antes: %', left(pending, 200) using errcode = '23514'; end if;
      if new.needs_approval and new.approved_at is null then raise exception 'Esta tarefa precisa de aprovação antes de ser concluída.' using errcode = '23514'; end if;
    end if;
    new.completed_at := coalesce(new.completed_at, now());
  else
    new.completed_at := null;
    if tg_op = 'UPDATE' and old.status = 'concluida' then new.approved_at := null; new.approved_by := null; end if;
  end if;
  return new;
end $$;
create trigger a_rules before insert or update on tasks for each row execute function app.tasks_before();

create function approve_task(org uuid, p_task uuid) returns void language plpgsql set search_path = public, app as $$
declare t tasks;
begin
  select * into t from tasks where id = p_task and organization_id = org;
  if t.id is null then raise exception 'Tarefa não encontrada.' using errcode = '23514'; end if;
  if t.assignee_id = auth.uid() and org not in (select app.owner_org_ids()) then raise exception 'Quem executa a tarefa não pode aprová-la.' using errcode = '42501'; end if;
  perform set_config('app.approving', 'on', true);
  update tasks set approved_at = now(), approved_by = auth.uid() where id = p_task;
  perform set_config('app.approving', '', true);
end $$;

create function app.tasks_after() returns trigger language plpgsql security definer set search_path = '' as $$
declare nid uuid;
begin
  -- Recorrência: ao concluir, cria a próxima uma única vez
  if new.status = 'concluida' and old.status <> 'concluida' and new.recurrence <> 'nenhuma' and new.next_id is null then
    insert into public.tasks(organization_id, client_id, project_id, service_id, title, description, priority, assignee_id, due_on, estimated_hours, recurrence, needs_approval, created_by)
    values (new.organization_id, new.client_id, new.project_id, new.service_id, new.title, new.description, new.priority, new.assignee_id,
      (new.due_on + case new.recurrence when 'semanal' then interval '7 days' when 'quinzenal' then interval '14 days' else interval '1 month' end)::date, new.estimated_hours, new.recurrence, new.needs_approval, new.created_by) returning id into nid;
    update public.tasks set next_id = nid where id = new.id;
  end if;
  return null;
end $$;
create trigger y_recur after update on tasks for each row execute function app.tasks_after();

-- ───────────── Comercial ─────────────
create table pipeline_stages (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references organizations(id) on delete cascade,
  name text not null check (length(btrim(name)) between 2 and 60), position int not null default 0,
  probability int not null default 0 check (probability between 0 and 100), kind text not null default 'aberto' check (kind in ('aberto','ganho','perdido')),
  created_at timestamptz not null default now(), unique (organization_id, id));
create unique index one_won on pipeline_stages(organization_id) where kind = 'ganho';
create unique index one_lost on pipeline_stages(organization_id) where kind = 'perdido';
create function app.stage_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.organizations where id = old.organization_id) and old.kind <> 'aberto' and (tg_op = 'DELETE' or new.kind <> old.kind) then
    raise exception 'Os estágios Ganho e Perdido são obrigatórios. Você pode renomeá-los.' using errcode = '23514'; end if;
  return coalesce(new, old);
end $$;
create trigger guard before update or delete on pipeline_stages for each row execute function app.stage_guard();

create table opportunities (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references organizations(id) on delete cascade,
  stage_id uuid not null, client_id uuid,
  company text not null check (length(btrim(company)) between 2 and 160), decision_maker text, phone text, email text, niche text, source text,
  estimated_revenue numeric(14,2) check (estimated_revenue >= 0), media_budget numeric(14,2) check (media_budget >= 0),
  monthly_value numeric(14,2) check (monthly_value >= 0), one_time_value numeric(14,2) check (one_time_value >= 0),
  probability int check (probability between 0 and 100), owner_id uuid, next_action text, next_action_on date, expected_close_on date,
  lost_reason text, notes text, closed_on date, stage_changed_at timestamptz not null default now(),
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique (organization_id, id),
  foreign key (organization_id, stage_id) references pipeline_stages(organization_id, id),
  foreign key (organization_id, client_id) references clients(organization_id, id) on delete set null (client_id),
  foreign key (organization_id, owner_id) references organization_members(organization_id, user_id) on delete set null (owner_id));
create function app.opportunity_before() returns trigger language plpgsql set search_path = '' as $$
declare s record;
begin
  select kind, probability into s from public.pipeline_stages where id = new.stage_id and organization_id = new.organization_id;
  if tg_op = 'INSERT' or new.stage_id <> old.stage_id then
    new.stage_changed_at := now();
    if tg_op = 'UPDATE' or new.probability is null then new.probability := s.probability; end if;
    new.closed_on := case when s.kind = 'aberto' then null else app.today() end;
  end if;
  if s.kind = 'perdido' and coalesce(btrim(new.lost_reason), '') = '' then raise exception 'Informe o motivo da perda.' using errcode = '23514'; end if;
  if s.kind <> 'perdido' then new.lost_reason := null; end if;
  return new;
end $$;
create trigger a_rules before insert or update on opportunities for each row execute function app.opportunity_before();

create table proposals (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references organizations(id) on delete cascade,
  opportunity_id uuid not null, number text not null default '', title text not null check (length(btrim(title)) between 2 and 200),
  status text not null default 'rascunho' check (status in ('rascunho','enviada','aceita','recusada')),
  intro text, terms text, valid_until date, sent_on date,
  items jsonb not null default '[]' check (jsonb_typeof(items) = 'array'),
  monthly_total numeric(14,2) not null default 0, one_time_total numeric(14,2) not null default 0,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id), unique (organization_id, number),
  foreign key (organization_id, opportunity_id) references opportunities(organization_id, id) on delete cascade);
create function app.proposal_before() returns trigger language plpgsql security definer set search_path = '' as $$
declare n int; y text := to_char(app.today(), 'YYYY');
begin
  if coalesce(new.number, '') = '' then
    perform pg_advisory_xact_lock(hashtext('proposal:' || new.organization_id::text));
    select coalesce(max(substring(number from '^PR-' || y || '-([0-9]{1,6})$')::int), 0) + 1 into n from public.proposals where organization_id = new.organization_id;
    new.number := 'PR-' || y || '-' || lpad(n::text, 3, '0');
  end if;
  select coalesce(sum((i ->> 'qty')::numeric * (i ->> 'price')::numeric) filter (where (i ->> 'monthly')::boolean), 0), coalesce(sum((i ->> 'qty')::numeric * (i ->> 'price')::numeric) filter (where not (i ->> 'monthly')::boolean), 0)
    into new.monthly_total, new.one_time_total from jsonb_array_elements(new.items) i;
  if new.status = 'enviada' then new.sent_on := coalesce(new.sent_on, app.today()); end if;
  return new;
end $$;
create trigger a_rules before insert or update on proposals for each row execute function app.proposal_before();

-- Converte sem duplicar: reaproveita o cliente já ligado ou com o mesmo nome
create function convert_opportunity(org uuid, p_opp uuid, p_template uuid default null, p_start date default null) returns uuid language plpgsql set search_path = public, app as $$
declare o opportunities; cid uuid; won uuid;
begin
  select * into o from opportunities where id = p_opp and organization_id = org for update;
  if o.id is null then raise exception 'Oportunidade não encontrada.' using errcode = '23514'; end if;
  cid := o.client_id;
  if cid is null then select id into cid from clients where organization_id = org and deleted_at is null and lower(btrim(trade_name)) = lower(btrim(o.company)); end if;
  if cid is null then
    insert into clients(organization_id, trade_name, niche, source, owner_id, media_budget_monthly, avg_monthly_revenue, status, relationship_start)
      values (org, o.company, o.niche, o.source, o.owner_id, o.media_budget, o.estimated_revenue, 'onboarding', coalesce(p_start, app.today())) returning id into cid;
    if o.decision_maker is not null then insert into client_contacts(organization_id, client_id, name, phone, email, is_decision_maker) values (org, cid, o.decision_maker, o.phone, o.email, true); end if;
  end if;
  if coalesce(o.monthly_value, 0) + coalesce(o.one_time_value, 0) > 0 and app.has_perm(org, 'contracts.write') and not exists (select 1 from contracts where client_id = cid) then
    insert into contracts(organization_id, client_id, number, status, start_date, recurring_amount, setup_fee) values (org, cid, '', 'rascunho', coalesce(p_start, app.today()), coalesce(o.monthly_value, 0), o.one_time_value);
  end if;
  if p_template is not null and not exists (select 1 from onboarding_instances where client_id = cid and status = 'em_andamento') then perform start_onboarding(org, cid, p_template, coalesce(p_start, app.today()), o.owner_id); end if;
  select id into won from pipeline_stages where organization_id = org and kind = 'ganho';
  update opportunities set client_id = cid, stage_id = won where id = p_opp;
  return cid;
end $$;

alter table documents add column work_task_id uuid, add column transaction_id uuid, add column shared_with_client boolean not null default false,
  add foreign key (organization_id, work_task_id) references tasks(organization_id, id) on delete set null (work_task_id),
  add foreign key (organization_id, transaction_id) references financial_transactions(organization_id, id) on delete set null (transaction_id);
create policy upd on documents for update to authenticated using (organization_id in (select app.org_ids('documents.write'))) with check (organization_id in (select app.org_ids('documents.write')));
grant update (shared_with_client, category, name) on documents to authenticated;

-- ───────────── Consultas ─────────────
create view transactions_view with (security_invoker = true) as
select t.*, c.trade_name client_name, k.number contract_number, g.name category_name, g.dre_group, cc.name cost_center_name,
  case when t.status = 'aberto' and t.due_on < app.today() then 'atrasado' else t.status end effective_status,
  case when t.status = 'aberto' and t.due_on < app.today() then app.today() - t.due_on end days_late
from financial_transactions t join financial_categories g on g.id = t.category_id
left join clients c on c.id = t.client_id left join contracts k on k.id = t.contract_id left join cost_centers cc on cc.id = t.cost_center_id;
grant select on transactions_view to authenticated, solarius_system;

-- DRE por competência (quando pertence) ou caixa (quando pagou). Verba de mídia fica fora.
-- Competência: cobrança trimestral ou anual é reconhecida mês a mês (o último mês absorve o arredondamento)
create view accruals with (security_invoker = true) as
  select t.id, t.organization_id, t.client_id, t.category_id, t.kind, t.status, (t.competence_on + make_interval(months => s))::date competence_on,
    case when s < t.spread_months - 1 then round(t.amount / t.spread_months, 2) else t.amount - round(t.amount / t.spread_months, 2) * (t.spread_months - 1) end amount
  from financial_transactions t cross join lateral generate_series(0, t.spread_months - 1) s;
grant select on accruals to authenticated, solarius_system;
create function dre_facts(org uuid, d_from date, d_to date, basis text) returns table(month text, dre_group text, category text, amount numeric)
language sql stable set search_path = public, app as $$
  select to_char(t.day, 'YYYY-MM'), g.dre_group, g.name,
         sum(t.amount * case when g.dre_group = 'nao_operacional' and t.kind = 'despesa' then -1 else 1 end)
  from (select category_id, kind, paid_on as day, paid_amount as amount from financial_transactions where basis = 'caixa' and organization_id = org and status = 'pago'
        union all select category_id, kind, competence_on, amount from accruals where basis is distinct from 'caixa' and organization_id = org and status <> 'cancelado') t join financial_categories g on g.id = t.category_id
  where g.dre_group <> 'verba_midia' and t.day between d_from and d_to
  group by 1, 2, 3
$$;
create function cash_flow(org uuid, d_from date, d_to date) returns table(day date, realized_in numeric, realized_out numeric, expected_in numeric, expected_out numeric, media_in numeric, media_out numeric)
language sql stable set search_path = public, app as $$
  select coalesce(t.paid_on, greatest(t.due_on, app.today())),
    coalesce(sum(t.paid_amount) filter (where t.kind = 'receita' and t.status = 'pago' and g.dre_group <> 'verba_midia'), 0), coalesce(sum(t.paid_amount) filter (where t.kind = 'despesa' and t.status = 'pago' and g.dre_group <> 'verba_midia'), 0),
    coalesce(sum(t.amount) filter (where t.kind = 'receita' and t.status = 'aberto' and g.dre_group <> 'verba_midia'), 0), coalesce(sum(t.amount) filter (where t.kind = 'despesa' and t.status = 'aberto' and g.dre_group <> 'verba_midia'), 0),
    coalesce(sum(coalesce(t.paid_amount, t.amount)) filter (where t.kind = 'receita' and g.dre_group = 'verba_midia'), 0), coalesce(sum(coalesce(t.paid_amount, t.amount)) filter (where t.kind = 'despesa' and g.dre_group = 'verba_midia'), 0)
  from financial_transactions t join financial_categories g on g.id = t.category_id
  where t.organization_id = org and t.status <> 'cancelado' and coalesce(t.paid_on, greatest(t.due_on, app.today())) between d_from and d_to group by 1 order by 1
$$;

-- Fatos para rentabilidade; o rateio é calculado em src/lib/finance.ts
create function profitability_facts(org uuid, d_from date, d_to date) returns jsonb language plpgsql stable set search_path = public, app as $$
begin
  if not app.has_perm(org, 'finance.read') then raise exception 'Você não tem permissão para esta ação.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'clients', coalesce((select jsonb_agg(x order by x ->> 'name') from (
      select jsonb_build_object('id', c.id, 'name', c.trade_name, 'status', c.status,
        'groups', coalesce((select jsonb_object_agg(dre_group, amt) from (
          select dre_group, sum(amt) amt from (
            select g.dre_group, t.amount amt from accruals t join financial_categories g on g.id = t.category_id where t.client_id = c.id and t.status <> 'cancelado' and t.competence_on between d_from and d_to and g.dre_group not in ('verba_midia','nao_operacional')
            union all
            select g.dre_group, t.amount * a.pct / 100 from cost_allocations a join accruals t on t.id = a.transaction_id join financial_categories g on g.id = t.category_id where a.client_id = c.id and t.client_id is null and t.status <> 'cancelado' and t.competence_on between d_from and d_to and g.dre_group not in ('verba_midia','nao_operacional')) z group by 1) y), '{}'),
        'minutes', coalesce((select sum(minutes) from time_entries e where e.client_id = c.id and e.worked_on between d_from and d_to), 0),
        'labor', coalesce((select sum(e.minutes / 60.0 * k.hourly_cost) from time_entries e join time_entry_costs k on k.time_entry_id = e.id where e.client_id = c.id and e.worked_on between d_from and d_to), 0),
        'uncosted', coalesce((select sum(minutes) from time_entries e where e.client_id = c.id and e.worked_on between d_from and d_to and not exists (select 1 from time_entry_costs k where k.time_entry_id = e.id)), 0),
        'plan_hours', (select sum(s.estimated_hours) from contracts k join contract_services cs on cs.contract_id = k.id join services s on s.id = cs.service_id where k.client_id = c.id and k.status = 'ativo' and s.periodicity = 'mensal'),
        'out_of_scope', (select count(*) from tasks t where t.client_id = c.id and t.out_of_scope and t.created_at::date between d_from and d_to)) x
      from clients c where c.organization_id = org and c.deleted_at is null) q), '[]'),
    'shared', coalesce((select jsonb_object_agg(dre_group, amt) from (
      select g.dre_group, sum(t.amount * (1 - coalesce((select sum(pct) from cost_allocations a where a.transaction_id = t.id), 0) / 100)) amt
      from accruals t join financial_categories g on g.id = t.category_id
      where t.organization_id = org and t.kind = 'despesa' and t.client_id is null and t.status <> 'cancelado' and t.competence_on between d_from and d_to and g.dre_group not in ('verba_midia','nao_operacional') group by 1) z), '{}'),
    'method', coalesce((select settings ->> 'allocation_method' from organizations where id = org), 'receita'));
end $$;

create function finance_summary(org uuid, d_from date, d_to date) returns jsonb language plpgsql stable set search_path = public, app as $$
begin
  if not app.has_perm(org, 'finance.read') then raise exception 'Você não tem permissão para esta ação.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'accrual', coalesce((select jsonb_object_agg(dre_group, a) from (select dre_group, sum(amount) a from dre_facts(org, d_from, d_to, 'competencia') group by 1) z), '{}'),
    'received', coalesce((select sum(t.paid_amount) from transactions_view t where t.organization_id = org and t.kind = 'receita' and t.status = 'pago' and t.paid_on between d_from and d_to and t.dre_group <> 'verba_midia'), 0),
    'expected', coalesce((select sum(t.amount) from transactions_view t where t.organization_id = org and t.kind = 'receita' and t.status = 'aberto' and t.due_on between d_from and d_to and t.dre_group <> 'verba_midia'), 0),
    'overdue', coalesce((select sum(t.amount) from transactions_view t where t.organization_id = org and t.kind = 'receita' and t.effective_status = 'atrasado' and t.dre_group <> 'verba_midia'), 0),
    'overdue_list', coalesce((select jsonb_agg(jsonb_build_object('id', client_id, 'name', coalesce(client_name, description), 'amount', amount, 'days', days_late) order by days_late desc) from transactions_view t where t.organization_id = org and t.kind = 'receita' and t.effective_status = 'atrasado' and t.dre_group <> 'verba_midia'), '[]'),
    'due_90', coalesce((select sum(t.amount) from transactions_view t where t.organization_id = org and t.kind = 'receita' and t.status <> 'cancelado' and t.due_on between app.today() - 90 and app.today() and t.dre_group <> 'verba_midia'), 0),
    'overdue_90', coalesce((select sum(t.amount) from transactions_view t where t.organization_id = org and t.kind = 'receita' and t.effective_status = 'atrasado' and t.due_on >= app.today() - 90 and t.dre_group <> 'verba_midia'), 0));
end $$;

-- Gera os lançamentos do mês a partir dos contratos vigentes e recorrências. Repetir não duplica.
create function generate_month(org uuid, p_month date) returns int language plpgsql set search_path = public, app as $$
declare m date := date_trunc('month', p_month)::date; last date := (date_trunc('month', p_month) + interval '1 month - 1 day')::date; n int := 0; k int; rec uuid; avu uuid;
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
  select org, r.kind, r.description, r.category_id, r.cost_center_id, r.client_id, r.id, r.supplier, r.amount, m, m + least(r.due_day, extract(day from last)::int) - 1, r.interval_months, 'recurring:' || r.id || ':' || to_char(m, 'YYYY-MM')
  from recurring_transactions r where r.organization_id = org and r.is_active and date_trunc('month', r.starts_on) <= m and (r.ends_on is null or r.ends_on >= m)
    and ((extract(year from m) - extract(year from r.starts_on)) * 12 + extract(month from m) - extract(month from r.starts_on))::int % r.interval_months = 0
  on conflict (organization_id, auto_key) do nothing;
  get diagnostics k = row_count; return n + k;
end $$;

create function agenda(org uuid, d_from date, d_to date) returns table(kind text, id uuid, day date, at timestamptz, title text, subtitle text, done boolean, owner_id uuid)
language sql stable set search_path = public, app as $$
  select 'reuniao', m.id, (m.starts_at at time zone 'America/Sao_Paulo')::date, m.starts_at, m.title, c.trade_name, m.status = 'realizada', m.owner_id from meetings m join clients c on c.id = m.client_id where m.organization_id = org and m.status <> 'cancelada' and (m.starts_at at time zone 'America/Sao_Paulo')::date between d_from and d_to
  union all select 'tarefa', t.id, t.due_on, null, t.title, c.trade_name, t.status = 'concluida', t.assignee_id from tasks t left join clients c on c.id = t.client_id where t.organization_id = org and t.status <> 'cancelada' and t.due_on between d_from and d_to
  union all select 'contrato', k.id, k.end_date, null, 'Vencimento ' || k.number, k.client_name, false, null from contracts_view k where k.organization_id = org and k.status = 'ativo' and k.end_date between d_from and d_to
  union all select 'oportunidade', o.id, o.next_action_on, null, coalesce(o.next_action, 'Próxima ação'), o.company, false, o.owner_id from opportunities o join pipeline_stages s on s.id = o.stage_id where o.organization_id = org and s.kind = 'aberto' and o.next_action_on between d_from and d_to
$$;

-- ───────────── Segurança ─────────────
do $$ declare r record; begin
  for r in select * from (values
    ('cost_centers','finance.read','finance.write','finance.write','finance.write'), ('financial_categories','finance.read','finance.write','finance.write','finance.write'),
    ('recurring_transactions','finance.read','finance.write','finance.write','finance.write'), ('financial_transactions','finance.read','finance.write','finance.write','finance.write'),
    ('cost_allocations','finance.read','finance.write','finance.write','finance.write'), ('member_costs','finance.read','finance.write','finance.write','finance.write'), ('time_entry_costs','finance.read',null,null,null),
    ('projects','tasks.read','tasks.write','tasks.write','tasks.write'), ('tasks','tasks.read','tasks.write','tasks.write','tasks.write'),
    ('pipeline_stages','pipeline.read','pipeline.write','pipeline.write','pipeline.write'), ('opportunities','pipeline.read','pipeline.write','pipeline.write','pipeline.write'), ('proposals','pipeline.read','pipeline.write','pipeline.write','pipeline.write')
  ) v(t, s, i, u, d) loop perform app.std_rls(r.t, r.s, r.i, r.u, r.d); if r.t <> 'time_entry_costs' then perform app.std_triggers(r.t); end if; end loop;
end $$;
alter table work_comments enable row level security; grant select, insert, delete on work_comments to authenticated;
create policy sel on work_comments for select to authenticated using (organization_id in (select app.org_ids('tasks.read')));
create policy ins on work_comments for insert to authenticated with check (created_by = auth.uid() and organization_id in (select app.org_ids('tasks.write')));
create policy del on work_comments for delete to authenticated using (created_by = auth.uid() and organization_id in (select app.org_ids('tasks.write')));
-- Cada um lança e corrige só as próprias horas
alter table time_entries enable row level security; grant select, insert, update, delete on time_entries to authenticated;
create policy sel on time_entries for select to authenticated using (organization_id in (select app.org_ids('tasks.read')));
create policy ins on time_entries for insert to authenticated with check (user_id = auth.uid() and organization_id in (select app.org_ids('tasks.write')));
create policy upd on time_entries for update to authenticated using (user_id = auth.uid() and organization_id in (select app.org_ids('tasks.write'))) with check (user_id = auth.uid() and organization_id in (select app.org_ids('tasks.write')));
create policy del on time_entries for delete to authenticated using (user_id = auth.uid() and organization_id in (select app.org_ids('tasks.write')));
select app.std_triggers('time_entries');

-- ───────────── Conteúdo inicial de cada empresa ─────────────
create function app.seed_org(org uuid) returns void language plpgsql security definer set search_path = public, app as $$
begin
  insert into pipeline_stages(organization_id, name, position, probability, kind) select org, * from (values ('Prospecção',1,5,'aberto'),('Contato iniciado',2,10,'aberto'),('Qualificação',3,20,'aberto'),('Reunião agendada',4,30,'aberto'),('Diagnóstico realizado',5,45,'aberto'),('Proposta enviada',6,60,'aberto'),('Negociação',7,75,'aberto'),('Contrato enviado',8,90,'aberto'),('Ganho',9,100,'ganho'),('Perdido',10,0,'perdido')) v
    where not exists (select 1 from pipeline_stages where organization_id = org);
  insert into financial_categories(organization_id, name, kind, dre_group) select org, * from (values ('Mensalidades','receita','receita_recorrente'),('Projetos e implementação','receita','receita_avulsa'),('Verba de mídia recebida','receita','verba_midia'),('Rendimentos','receita','nao_operacional'),
    ('Impostos sobre faturamento','despesa','impostos'),('Prestadores e terceiros','despesa','terceiros'),('Comissões','despesa','comissoes'),('Outros custos do cliente','despesa','custo_variavel'),('Folha de pagamento','despesa','folha'),('Pró-labore','despesa','pro_labore'),('Ferramentas e softwares','despesa','ferramentas'),('Despesas fixas','despesa','despesa_fixa'),('Marketing e vendas','despesa','marketing_vendas'),('Verba de mídia repassada','despesa','verba_midia'),('Tarifas e juros','despesa','nao_operacional')) v on conflict do nothing;
  insert into cost_centers(organization_id, name) select org, * from (values ('Operação'),('Comercial'),('Administrativo')) v on conflict do nothing;
end $$;
revoke all on function app.seed_org from public;
select app.seed_org(id) from organizations;

grant execute on function approve_task, convert_opportunity, dre_facts, cash_flow, profitability_facts, finance_summary, generate_month, agenda to authenticated, solarius_system;
grant execute on function app.finance_before, app.allocation_check, app.tasks_before, app.stage_guard, app.opportunity_before to authenticated;
grant execute on all functions in schema app to solarius_system;
