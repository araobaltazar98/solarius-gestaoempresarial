create schema app;
grant usage on schema app to authenticated;
revoke create on schema public from public;
grant usage on schema public to authenticated;

-- ───────────── Organizações, perfis, funções e permissões ─────────────
create table organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 2 and 120),
  is_demo boolean not null default false,
  settings jsonb not null default '{"contract_alert_days":[90,60,30,15,7]}'::jsonb check (jsonb_typeof(settings) = 'object'),
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table profiles (
  id uuid primary key references auth."user"(id) on delete cascade,
  name text not null,
  email text not null,
  created_at timestamptz not null default now()
);

create table permissions (
  key text primary key,
  module text not null,
  label text not null,
  position int not null
);
insert into permissions(key, module, label, position) values
  ('clients.read','Clientes','Ver clientes',10),
  ('clients.write','Clientes','Criar e editar clientes',11),
  ('clients.delete','Clientes','Arquivar e excluir clientes',12),
  ('contracts.read','Contratos','Ver contratos e valores',20),
  ('contracts.write','Contratos','Criar e editar contratos',21),
  ('contracts.delete','Contratos','Excluir rascunhos de contrato',22),
  ('services.read','Serviços','Ver catálogo de serviços',30),
  ('services.write','Serviços','Editar catálogo de serviços',31),
  ('onboarding.read','Onboarding','Ver onboarding',40),
  ('onboarding.write','Onboarding','Conduzir onboarding e modelos',41),
  ('meetings.read','Reuniões','Ver reuniões e transcrições',50),
  ('meetings.write','Reuniões','Criar e editar reuniões',51),
  ('documents.read','Documentos','Ver e baixar documentos',60),
  ('documents.write','Documentos','Enviar e excluir documentos',61),
  ('team.manage','Equipe','Gerenciar equipe',70),
  ('settings.manage','Configurações','Alterar configurações da empresa',80),
  ('audit.read','Auditoria','Ver histórico de atividades',90);

create table roles (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  key text not null,
  name text not null,
  description text,
  position int not null default 0,
  unique (organization_id, id),
  unique (organization_id, key)
);

create table role_permissions (
  organization_id uuid not null,
  role_id uuid not null,
  permission text not null references permissions(key) on delete cascade,
  primary key (role_id, permission),
  foreign key (organization_id, role_id) references roles(organization_id, id) on delete cascade
);

create table organization_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  role_id uuid not null,
  job_title text,
  status text not null default 'ativo' check (status in ('ativo','suspenso')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, user_id),
  foreign key (organization_id, role_id) references roles(organization_id, id) on delete cascade
);
create index on organization_members(user_id);

-- ───────────── Funções de autorização (security definer: evitam recursão de RLS) ─────────────
create function app.org_ids(perm text) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select m.organization_id
  from public.organization_members m
  join public.roles r on r.id = m.role_id
  where m.user_id = auth.uid() and m.status = 'ativo'
    and (r.key = 'proprietario' or exists (
      select 1 from public.role_permissions rp where rp.role_id = m.role_id and rp.permission = perm))
$$;

create function app.member_org_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select organization_id from public.organization_members where user_id = auth.uid() and status = 'ativo'
$$;

create function app.owner_org_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select m.organization_id from public.organization_members m join public.roles r on r.id = m.role_id
  where m.user_id = auth.uid() and m.status = 'ativo' and r.key = 'proprietario'
$$;

create function app.has_perm(org uuid, perm text) returns boolean
language sql stable set search_path = '' as $$ select org in (select app.org_ids(perm)) $$;

create function app.today() returns date language sql stable set search_path = '' as $$
  select (now() at time zone 'America/Sao_Paulo')::date
$$;

create function app.touch() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

-- Perfil público acompanha o usuário de autenticação
create function app.sync_profile() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(id, name, email) values (new.id, new.name, new.email)
  on conflict (id) do update set name = excluded.name, email = excluded.email;
  return new;
end $$;
create trigger sync_profile after insert or update of name, email on auth."user"
  for each row execute function app.sync_profile();

-- ───────────── Serviços ─────────────
create table services (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  name text not null check (length(btrim(name)) between 2 and 160),
  category text,
  description text,
  reference_price numeric(14,2) check (reference_price >= 0),
  estimated_cost numeric(14,2) check (estimated_cost >= 0),
  estimated_hours numeric(8,2) check (estimated_hours >= 0),
  periodicity text not null default 'mensal' check (periodicity in ('mensal','trimestral','semestral','anual','avulso')),
  delivery_mode text not null default 'interno' check (delivery_mode in ('interno','terceirizado','parceiro')),
  deliverables text,
  scope_limits text,
  sla text,
  owner_id uuid,
  status text not null default 'ativo' check (status in ('ativo','inativo')),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, owner_id) references organization_members(organization_id, user_id) on delete set null (owner_id)
);
create unique index services_name_uq on services(organization_id, lower(name));

-- ───────────── Clientes ─────────────
create table clients (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  trade_name text not null check (length(btrim(trade_name)) between 2 and 160),
  legal_name text,
  tax_id text check (tax_id ~ '^([0-9]{11}|[0-9A-Z]{12}[0-9]{2})$'),
  logo_document_id uuid,
  niche text, sub_niche text, business_model text, company_size text,
  address text, city text, state text, country text default 'Brasil',
  website text, instagram text, social_links text,
  source text,
  owner_id uuid,
  status text not null default 'onboarding' check (status in ('onboarding','ativo','pausado','inativo','cancelado')),
  relationship_start date,
  ended_on date,
  cancel_reason text,
  -- estratégico (nulo = desconhecido)
  avg_monthly_revenue numeric(14,2) check (avg_monthly_revenue >= 0),
  avg_ticket numeric(14,2) check (avg_ticket >= 0),
  contribution_margin_pct numeric(6,2) check (contribution_margin_pct between -100 and 100),
  service_capacity text, products_services text, operating_region text, target_audience text,
  differentials text, competitors text, business_goals text, sales_targets text, challenges text,
  -- marketing. A verba de mídia é do cliente: nunca entra em receita da assessoria.
  media_budget_monthly numeric(14,2) check (media_budget_monthly >= 0),
  media_budget_by_platform jsonb not null default '{}'::jsonb check (jsonb_typeof(media_budget_by_platform) = 'object'),
  crm_used text, landing_pages text, tracking_setup text,
  notes text,
  deleted_at timestamptz,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  check (ended_on is null or relationship_start is null or ended_on >= relationship_start),
  foreign key (organization_id, owner_id) references organization_members(organization_id, user_id) on delete set null (owner_id)
);
create unique index clients_tax_uq on clients(organization_id, tax_id) where tax_id is not null and deleted_at is null;
create index on clients(organization_id, status) where deleted_at is null;

create table client_contacts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  client_id uuid not null,
  name text not null check (length(btrim(name)) between 2 and 160),
  job_title text, phone text, whatsapp text, email text,
  preferred_channel text check (preferred_channel in ('whatsapp','telefone','email','reuniao')),
  is_decision_maker boolean not null default false,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (organization_id, client_id) references clients(organization_id, id) on delete cascade
);
create index on client_contacts(client_id);
create unique index one_decision_maker on client_contacts(client_id) where is_decision_maker;

create table client_business_metrics (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  client_id uuid not null,
  month date not null check (extract(day from month) = 1),
  revenue numeric(14,2) check (revenue >= 0),
  media_spend numeric(14,2) check (media_spend >= 0),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (client_id, month),
  foreign key (organization_id, client_id) references clients(organization_id, id) on delete cascade
);

create table client_assets (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  client_id uuid not null,
  asset_type text not null check (asset_type in ('meta_bm','meta_ad_account','meta_pixel','google_ads','ga4','gtm','tiktok_ads','linkedin_ads','whatsapp_business','site','landing_page','dominio','crm','outro')),
  name text,
  external_id text,
  url text,
  access_status text not null default 'pendente' check (access_status in ('pendente','solicitado','concedido','sem_acesso','nao_aplicavel')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (organization_id, client_id) references clients(organization_id, id) on delete cascade
);
create index on client_assets(client_id);

create table client_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  client_id uuid not null,
  kind text not null check (kind in ('contato','nota','reclamacao','elogio','fora_escopo','upsell','status','contrato','reuniao','onboarding','documento','cadastro')),
  title text not null check (length(btrim(title)) between 2 and 200),
  description text,
  occurred_at timestamptz not null default now(),
  source text not null default 'manual' check (source in ('manual','auto')),
  permission text not null default 'clients.read' references permissions(key),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  foreign key (organization_id, client_id) references clients(organization_id, id) on delete cascade
);
create index on client_events(client_id, occurred_at desc);

-- ───────────── Contratos ─────────────
create table contracts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  client_id uuid not null,
  number text not null,
  contract_type text not null default 'recorrente' check (contract_type in ('recorrente','projeto','consultoria','outro')),
  status text not null default 'rascunho' check (status in ('rascunho','em_negociacao','aguardando_assinatura','ativo','suspenso','encerrado','cancelado')),
  signed_on date, start_date date, end_date date,
  loyalty_months int check (loyalty_months between 0 and 120),
  recurring_amount numeric(14,2) not null default 0 check (recurring_amount >= 0),
  billing_interval_months int not null default 1 check (billing_interval_months in (1,2,3,6,12)),
  setup_fee numeric(14,2) check (setup_fee >= 0),
  variable_terms text,
  media_fee_pct numeric(6,3) check (media_fee_pct between 0 and 100),
  payment_method text check (payment_method in ('pix','boleto','cartao','transferencia','outro')),
  due_day int check (due_day between 1 and 31),
  adjustment_index text check (adjustment_index in ('ipca','igpm','inpc','fixo','nenhum')),
  adjustment_pct numeric(6,2),
  next_adjustment_on date,
  auto_renew boolean not null default false,
  notice_days int check (notice_days between 0 and 365),
  termination_fee text,
  terminated_on date,
  termination_reason text,
  notes text,
  -- usados pela trigger de versionamento
  change_effective_on date,
  change_kind text check (change_kind in ('alteracao','aditivo','reajuste')),
  change_note text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, number),
  check (end_date is null or start_date is null or end_date >= start_date),
  check (terminated_on is null or start_date is null or terminated_on >= start_date),
  check (status not in ('ativo','suspenso') or start_date is not null),
  foreign key (organization_id, client_id) references clients(organization_id, id) on delete cascade
);
create index on contracts(organization_id, status);
create index on contracts(client_id);

create table contract_versions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  contract_id uuid not null,
  version_no int not null,
  valid_from date not null,
  kind text not null check (kind in ('inicial','alteracao','aditivo','reajuste','status')),
  status text not null,
  recurring_amount numeric(14,2) not null,
  billing_interval_months int not null,
  media_fee_pct numeric(6,3),
  end_date date,
  note text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (contract_id, version_no),
  foreign key (organization_id, contract_id) references contracts(organization_id, id) on delete cascade
);

create table contract_services (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  contract_id uuid not null,
  service_id uuid not null,
  agreed_price numeric(14,2) check (agreed_price >= 0),
  scope_notes text,
  created_at timestamptz not null default now(),
  unique (contract_id, service_id),
  foreign key (organization_id, contract_id) references contracts(organization_id, id) on delete cascade,
  foreign key (organization_id, service_id) references services(organization_id, id)
);
create index on contract_services(service_id);

-- ───────────── Onboarding ─────────────
create table onboarding_templates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  name text not null check (length(btrim(name)) between 2 and 160),
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id)
);

create table onboarding_steps (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  template_id uuid not null,
  stage text not null check (length(btrim(stage)) between 2 and 80),
  stage_position int not null default 0,
  title text not null check (length(btrim(title)) between 2 and 200),
  position int not null default 0,
  due_offset_days int not null default 7 check (due_offset_days between 0 and 365),
  responsibility text not null default 'agencia' check (responsibility in ('agencia','cliente')),
  priority text not null default 'media' check (priority in ('baixa','media','alta','urgente')),
  created_at timestamptz not null default now(),
  foreign key (organization_id, template_id) references onboarding_templates(organization_id, id) on delete cascade
);
create index on onboarding_steps(template_id);

create table onboarding_instances (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  client_id uuid not null,
  template_name text not null,
  owner_id uuid,
  status text not null default 'em_andamento' check (status in ('em_andamento','concluido','cancelado')),
  started_on date not null default app.today(),
  finished_on date,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, client_id) references clients(organization_id, id) on delete cascade,
  foreign key (organization_id, owner_id) references organization_members(organization_id, user_id) on delete set null (owner_id)
);
create unique index one_open_onboarding on onboarding_instances(client_id) where status = 'em_andamento';

create table onboarding_tasks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  instance_id uuid not null,
  stage text not null check (length(btrim(stage)) between 2 and 80),
  stage_position int not null default 0,
  title text not null check (length(btrim(title)) between 2 and 200),
  description text,
  position int not null default 0,
  responsibility text not null default 'agencia' check (responsibility in ('agencia','cliente')),
  priority text not null default 'media' check (priority in ('baixa','media','alta','urgente')),
  status text not null default 'pendente' check (status in ('pendente','em_andamento','bloqueada','concluida','nao_aplicavel')),
  assignee_id uuid,
  due_on date,
  completed_at timestamptz,
  blocked_reason text,
  depends_on uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, instance_id) references onboarding_instances(organization_id, id) on delete cascade,
  foreign key (organization_id, assignee_id) references organization_members(organization_id, user_id) on delete set null (assignee_id)
);
create index on onboarding_tasks(instance_id);

create table task_comments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  task_id uuid not null,
  body text not null check (length(btrim(body)) between 1 and 4000),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  foreign key (organization_id, task_id) references onboarding_tasks(organization_id, id) on delete cascade
);
create index on task_comments(task_id);

-- ───────────── Reuniões ─────────────
create table meetings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  client_id uuid not null,
  title text not null check (length(btrim(title)) between 2 and 200),
  meeting_type text not null default 'acompanhamento' check (meeting_type in ('kickoff','acompanhamento','estrategica','resultado','comercial','retencao','outra')),
  status text not null default 'agendada' check (status in ('agendada','realizada','cancelada')),
  starts_at timestamptz not null,
  duration_minutes int check (duration_minutes between 5 and 1440),
  participants text, agenda text, meeting_url text, recording_url text,
  notes text, decisions text,
  next_meeting_at timestamptz,
  owner_id uuid,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, client_id) references clients(organization_id, id) on delete cascade,
  foreign key (organization_id, owner_id) references organization_members(organization_id, user_id) on delete set null (owner_id)
);
create index on meetings(organization_id, starts_at desc);
create index on meetings(client_id);

create table meeting_transcripts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  meeting_id uuid not null,
  source text not null check (source in ('texto','txt','docx','pdf')),
  file_name text,
  content text not null check (length(content) between 1 and 2000000),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  foreign key (organization_id, meeting_id) references meetings(organization_id, id) on delete cascade
);
create index on meeting_transcripts(meeting_id);

-- ───────────── Documentos ─────────────
create table documents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  client_id uuid,
  contract_id uuid,
  meeting_id uuid,
  task_id uuid,
  name text not null check (length(btrim(name)) between 1 and 255),
  category text not null default 'outro' check (category in ('contrato','aditivo','briefing','relatorio','criativo','financeiro','acesso','reuniao','logo','outro')),
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0),
  storage_path text not null unique,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, client_id) references clients(organization_id, id) on delete cascade,
  foreign key (organization_id, contract_id) references contracts(organization_id, id) on delete cascade,
  foreign key (organization_id, meeting_id) references meetings(organization_id, id) on delete set null (meeting_id),
  foreign key (organization_id, task_id) references onboarding_tasks(organization_id, id) on delete set null (task_id),
  check (storage_path like organization_id::text || '/%')
);
create index on documents(client_id);
create index on documents(organization_id, created_at desc);
alter table clients add foreign key (organization_id, logo_document_id) references documents(organization_id, id) on delete set null (logo_document_id);

-- ───────────── Preferências e auditoria ─────────────
create table saved_filters (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  user_id uuid not null default auth.uid() references profiles(id) on delete cascade,
  module text not null,
  name text not null check (length(btrim(name)) between 1 and 60),
  payload jsonb not null,
  created_at timestamptz not null default now(),
  unique (organization_id, user_id, module, name)
);

create table audit_logs (
  id bigint generated always as identity primary key,
  organization_id uuid not null references organizations(id) on delete cascade,
  actor_id uuid,
  action text not null check (action in ('criou','editou','excluiu')),
  entity text not null,
  entity_id uuid,
  entity_label text,
  changes jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index on audit_logs(organization_id, created_at desc);
