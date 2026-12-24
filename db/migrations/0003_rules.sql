-- ═════════════ Regras de integridade e de negócio ═════════════

do $$ declare t text; begin
  foreach t in array array['organizations','organization_members','services','clients','client_contacts','client_business_metrics','client_assets','contracts','onboarding_templates','onboarding_instances','onboarding_tasks','meetings'] loop
    execute format('create trigger touch before update on %I for each row execute function app.touch()', t);
  end loop;
end $$;

-- organization_id nunca muda depois de criado (impede mover registros entre empresas)
create function app.lock_org() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.organization_id is distinct from old.organization_id then
    raise exception 'Não é permitido mover registros entre empresas.' using errcode = '42501';
  end if;
  return new;
end $$;
do $$ declare t text; begin
  foreach t in array array['roles','organization_members','services','clients','client_contacts','client_business_metrics','client_assets','client_events','contracts','contract_services','onboarding_templates','onboarding_steps','onboarding_instances','onboarding_tasks','meetings','meeting_transcripts','documents'] loop
    execute format('create trigger lock_org before update on %I for each row execute function app.lock_org()', t);
  end loop;
end $$;

-- ───── Equipe: só proprietário mexe em proprietário; nunca ficar sem proprietário ─────
create function app.guard_members() returns trigger language plpgsql security definer set search_path = '' as $$
declare old_key text; new_key text; org uuid; actor_is_owner boolean;
begin
  if auth.uid() is null then return coalesce(new, old); end if; -- rotinas internas
  org := coalesce(new.organization_id, old.organization_id);
  if not exists (select 1 from public.organizations where id = org) then return coalesce(new, old); end if; -- cascata
  actor_is_owner := org in (select app.owner_org_ids());
  if tg_op <> 'INSERT' then select key into old_key from public.roles where id = old.role_id; end if;
  if tg_op <> 'DELETE' then select key into new_key from public.roles where id = new.role_id; end if;
  if ('proprietario' in (coalesce(old_key,''), coalesce(new_key,''))) and not actor_is_owner
     and exists (select 1 from public.organization_members where organization_id = org) then
    raise exception 'Somente um proprietário pode alterar proprietários.' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and old.user_id = auth.uid() and not actor_is_owner and new.role_id <> old.role_id then
    raise exception 'Você não pode alterar a própria função.' using errcode = '42501';
  end if;
  if old_key = 'proprietario' and (tg_op = 'DELETE' or new_key <> 'proprietario' or new.status <> 'ativo') then
    if not exists (select 1 from public.organization_members m join public.roles r on r.id = m.role_id
                   where m.organization_id = org and r.key = 'proprietario' and m.status = 'ativo' and m.id <> old.id) then
      raise exception 'A empresa precisa ter ao menos um proprietário ativo.' using errcode = '23514';
    end if;
  end if;
  return coalesce(new, old);
end $$;
create trigger guard_members before insert or update or delete on organization_members
  for each row execute function app.guard_members();

-- ───── Clientes ─────
create function app.clients_before() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.relationship_start is null and new.status in ('ativo','pausado','onboarding') then
    new.relationship_start := app.today();
  end if;
  if new.status in ('inativo','cancelado') then
    new.ended_on := coalesce(new.ended_on, app.today());
  else
    new.ended_on := null; new.cancel_reason := null;
  end if;
  if tg_op = 'UPDATE' then
    if (new.status in ('inativo','cancelado') and old.status is distinct from new.status) or (new.deleted_at is not null and old.deleted_at is null) then
      if exists (select 1 from public.contracts c where c.client_id = new.id and c.status in ('ativo','suspenso')) then
        raise exception 'Este cliente tem contrato vigente. Encerre ou cancele o contrato antes.' using errcode = '23514';
      end if;
    end if;
  end if;
  return new;
end $$;
create trigger a_rules before insert or update on clients for each row execute function app.clients_before();

create function app.log_event(org uuid, client uuid, k text, t text, d text default null, perm text default 'clients.read', at timestamptz default clock_timestamp())
returns void language sql security definer set search_path = '' as $$
  insert into public.client_events(organization_id, client_id, kind, title, description, source, permission, occurred_at, created_by)
  values (org, client, k, left(t, 200), d, 'auto', perm, at, auth.uid())
$$;
revoke all on function app.log_event from public;

create function app.status_label(s text) returns text language sql immutable set search_path = '' as $$
  select case s when 'onboarding' then 'Onboarding' when 'ativo' then 'Ativo' when 'pausado' then 'Pausado'
    when 'inativo' then 'Inativo' when 'cancelado' then 'Cancelado' when 'rascunho' then 'Rascunho'
    when 'em_negociacao' then 'Em negociação' when 'aguardando_assinatura' then 'Aguardando assinatura'
    when 'suspenso' then 'Suspenso' when 'encerrado' then 'Encerrado' else s end
$$;
create function app.brl(v numeric) returns text language sql immutable set search_path = '' as $$
  select 'R$ ' || translate(to_char(v, 'FM999,999,999,990.00'), ',.', '.,')
$$;

create function app.clients_after() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform app.log_event(new.organization_id, new.id, 'cadastro', 'Cliente cadastrado');
  elsif new.status is distinct from old.status then
    perform app.log_event(new.organization_id, new.id, 'status',
      format('Status: %s → %s', app.status_label(old.status), app.status_label(new.status)), new.cancel_reason);
  end if;
  return null;
end $$;
create trigger z_events after insert or update on clients for each row execute function app.clients_after();

-- ───── Contratos: numeração, encerramento e versionamento ─────
create function app.contracts_before() returns trigger language plpgsql security definer set search_path = '' as $$
declare y text := to_char(app.today(), 'YYYY'); n int;
begin
  if coalesce(btrim(new.number), '') = '' then
    perform pg_advisory_xact_lock(hashtext('contract:' || new.organization_id::text));
    select coalesce(max(substring(number from '^CT-' || y || '-([0-9]{1,6})$')::int), 0) + 1 into n
      from public.contracts where organization_id = new.organization_id;
    new.number := 'CT-' || y || '-' || lpad(n::text, 3, '0');
  end if;
  if new.status in ('encerrado','cancelado') then
    new.terminated_on := coalesce(new.terminated_on, greatest(app.today(), coalesce(new.start_date, app.today())));
  else
    new.terminated_on := null; new.termination_reason := null;
  end if;
  if tg_op = 'UPDATE' and new.client_id <> old.client_id and old.status <> 'rascunho' then
    raise exception 'Só é possível trocar o cliente de um contrato em rascunho.' using errcode = '23514';
  end if;
  if new.status in ('ativo','suspenso') and exists (select 1 from public.clients c where c.id = new.client_id and (c.deleted_at is not null or c.status in ('inativo','cancelado'))) then
    raise exception 'Reative o cliente antes de ativar um contrato.' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger a_rules before insert or update on contracts for each row execute function app.contracts_before();

create function app.contracts_after() returns trigger language plpgsql security definer set search_path = '' as $$
declare n int; vf date; k text; first_live boolean;
begin
  if tg_op = 'INSERT' then
    if new.status in ('suspenso','encerrado','cancelado') and new.start_date is not null then
      insert into public.contract_versions(organization_id, contract_id, version_no, valid_from, kind, status, recurring_amount, billing_interval_months, media_fee_pct, end_date, note)
      values (new.organization_id, new.id, 1, new.start_date, 'inicial', 'ativo', new.recurring_amount, new.billing_interval_months, new.media_fee_pct, new.end_date, new.change_note),
             (new.organization_id, new.id, 2, coalesce(new.terminated_on, greatest(app.today(), new.start_date)), 'status', new.status, new.recurring_amount, new.billing_interval_months, new.media_fee_pct, new.end_date, new.termination_reason);
    else
      insert into public.contract_versions(organization_id, contract_id, version_no, valid_from, kind, status, recurring_amount, billing_interval_months, media_fee_pct, end_date, note)
      values (new.organization_id, new.id, 1, case when new.status = 'ativo' then new.start_date else app.today() end, 'inicial', new.status, new.recurring_amount, new.billing_interval_months, new.media_fee_pct, new.end_date, new.change_note);
    end if;
    perform app.log_event(new.organization_id, new.client_id, 'contrato', format('Contrato %s criado (%s)', new.number, app.status_label(new.status)), null, 'contracts.read');
    return null;
  end if;

  if (new.status, new.recurring_amount, new.billing_interval_months, new.media_fee_pct, new.end_date)
     is distinct from (old.status, old.recurring_amount, old.billing_interval_months, old.media_fee_pct, old.end_date) then
    first_live := new.status = 'ativo' and not exists (
      select 1 from public.contract_versions v where v.contract_id = new.id and v.status = 'ativo');
    vf := case
      when first_live then new.start_date
      when new.status in ('encerrado','cancelado') and new.status <> old.status then new.terminated_on
      when new.change_effective_on is not null then new.change_effective_on
      else app.today() end;
    k := case when new.status <> old.status then 'status' else coalesce(new.change_kind, 'alteracao') end;
    select coalesce(max(version_no), 0) + 1 into n from public.contract_versions where contract_id = new.id;
    insert into public.contract_versions(organization_id, contract_id, version_no, valid_from, kind, status, recurring_amount, billing_interval_months, media_fee_pct, end_date, note)
    values (new.organization_id, new.id, n, vf, k, new.status, new.recurring_amount, new.billing_interval_months, new.media_fee_pct, new.end_date, coalesce(new.change_note, new.termination_reason));

    if new.status <> old.status then
      perform app.log_event(new.organization_id, new.client_id, 'contrato',
        format('Contrato %s: %s → %s', new.number, app.status_label(old.status), app.status_label(new.status)), new.termination_reason, 'contracts.read');
    end if;
    if new.recurring_amount <> old.recurring_amount or new.billing_interval_months <> old.billing_interval_months then
      perform app.log_event(new.organization_id, new.client_id, 'contrato',
        format('Contrato %s: valor alterado de %s para %s', new.number, app.brl(old.recurring_amount), app.brl(new.recurring_amount)), new.change_note, 'contracts.read');
    end if;
  end if;
  return null;
end $$;
create trigger z_versions after insert or update on contracts for each row execute function app.contracts_after();

-- Contrato que já valeu não é apagado: é encerrado ou cancelado. (A exclusão definitiva do cliente, LGPD, é a exceção.)
create function app.contracts_guard_delete() returns trigger language plpgsql set search_path = '' as $$
begin
  if old.status not in ('rascunho','em_negociacao','aguardando_assinatura')
     and coalesce(current_setting('app.purging', true), '') <> 'on'
     and exists (select 1 from public.organizations where id = old.organization_id) then
    raise exception 'Contratos que já vigoraram não podem ser excluídos. Use Encerrar ou Cancelar.' using errcode = '23514';
  end if;
  return old;
end $$;
create trigger guard_delete before delete on contracts for each row execute function app.contracts_guard_delete();

-- ───── Onboarding ─────
create function app.onboarding_task_before() returns trigger language plpgsql set search_path = '' as $$
declare pending text; inst text;
begin
  select status into inst from public.onboarding_instances where id = new.instance_id;
  if inst <> 'em_andamento' then
    raise exception 'Este onboarding já foi encerrado.' using errcode = '23514';
  end if;
  if cardinality(new.depends_on) > 0 then
    if new.id = any(new.depends_on) then raise exception 'Uma tarefa não pode depender dela mesma.' using errcode = '23514'; end if;
    if (select count(*) from public.onboarding_tasks t where t.id = any(new.depends_on) and t.instance_id = new.instance_id)
       <> (select count(distinct x) from unnest(new.depends_on) x) then
      raise exception 'Dependência inválida.' using errcode = '23514';
    end if;
    if exists (
      with recursive up(id) as (
        select unnest(new.depends_on)
        union select unnest(t.depends_on) from public.onboarding_tasks t join up on up.id = t.id
      ) select 1 from up where id = new.id) then
      raise exception 'Essa dependência criaria um ciclo entre tarefas.' using errcode = '23514';
    end if;
  end if;
  if new.status = 'concluida' then
    select string_agg(t.title, ', ') into pending from public.onboarding_tasks t
      where t.id = any(new.depends_on) and t.status not in ('concluida','nao_aplicavel');
    if pending is not null then
      raise exception 'Conclua antes: %', pending using errcode = '23514';
    end if;
    new.completed_at := coalesce(new.completed_at, now());
  else
    new.completed_at := null;
  end if;
  if new.status <> 'bloqueada' then new.blocked_reason := null; end if;
  return new;
end $$;
create trigger a_rules before insert or update on onboarding_tasks for each row execute function app.onboarding_task_before();

create function app.onboarding_instance_before() returns trigger language plpgsql set search_path = '' as $$
declare n int;
begin
  if new.status = 'concluido' and old.status <> 'concluido' then
    select count(*) into n from public.onboarding_tasks where instance_id = new.id and status not in ('concluida','nao_aplicavel');
    if n > 0 then raise exception 'Ainda há % tarefa(s) pendente(s). Conclua ou marque como não aplicável.', n using errcode = '23514'; end if;
  end if;
  if new.status = 'em_andamento' then new.finished_on := null; else new.finished_on := coalesce(new.finished_on, app.today()); end if;
  return new;
end $$;
create trigger a_rules before update on onboarding_instances for each row execute function app.onboarding_instance_before();

create function app.onboarding_instance_after() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform app.log_event(new.organization_id, new.client_id, 'onboarding', 'Onboarding iniciado', new.template_name);
  elsif new.status <> old.status then
    perform app.log_event(new.organization_id, new.client_id, 'onboarding',
      case new.status when 'concluido' then 'Onboarding concluído' when 'cancelado' then 'Onboarding cancelado' else 'Onboarding reaberto' end);
    if new.status = 'concluido' then
      update public.clients set status = 'ativo' where id = new.client_id and status = 'onboarding';
    end if;
  end if;
  return null;
end $$;
create trigger z_events after insert or update on onboarding_instances for each row execute function app.onboarding_instance_after();

-- ───── Linha do tempo: reuniões e documentos ─────
create function app.meetings_after() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.status <> old.status then
    perform app.log_event(new.organization_id, new.client_id, 'reuniao',
      format('Reunião %s: %s', new.status, new.title), null, 'meetings.read');
  end if;
  return null;
end $$;
create trigger z_events after insert or update on meetings for each row execute function app.meetings_after();

create function app.documents_after() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.client_id is not null and new.category <> 'logo' then
    perform app.log_event(new.organization_id, new.client_id, 'documento', 'Documento enviado: ' || new.name, null, 'documents.read');
  end if;
  return null;
end $$;
create trigger z_events after insert on documents for each row execute function app.documents_after();

-- ───── Auditoria ─────
create function app.audit() returns trigger language plpgsql security definer set search_path = '' as $$
declare o jsonb; n jsonb; diff jsonb := '{}'; org uuid; label text; k text;
begin
  if tg_op <> 'INSERT' then o := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then n := to_jsonb(new); end if;
  org := case when tg_table_name = 'organizations' then coalesce(n, o) ->> 'id' else coalesce(n, o) ->> 'organization_id' end;
  if not exists (select 1 from public.organizations where id = org) then return null; end if; -- exclusão da empresa em cascata
  if tg_op = 'UPDATE' then
    for k in select jsonb_object_keys(n) loop
      if k not in ('updated_at','change_effective_on','change_kind','change_note') and n -> k is distinct from o -> k then
        diff := diff || jsonb_build_object(k, jsonb_build_array(o -> k, n -> k));
      end if;
    end loop;
    if diff = '{}' then return null; end if;
  end if;
  label := coalesce(coalesce(n, o) ->> 'trade_name', coalesce(n, o) ->> 'title', coalesce(n, o) ->> 'number', coalesce(n, o) ->> 'name', coalesce(n, o) ->> 'permission');
  insert into public.audit_logs(organization_id, actor_id, action, entity, entity_id, entity_label, changes)
  values (org, auth.uid(), case tg_op when 'INSERT' then 'criou' when 'UPDATE' then 'editou' else 'excluiu' end,
          tg_table_name, (coalesce(n, o) ->> 'id')::uuid, label, diff);
  return null;
end $$;
do $$ declare t text; begin
  foreach t in array array['organizations','organization_members','role_permissions','services','clients','client_contacts','client_business_metrics','client_assets','contracts','contract_services','onboarding_templates','onboarding_steps','onboarding_instances','onboarding_tasks','meetings','documents'] loop
    execute format('create trigger zz_audit after insert or update or delete on %I for each row execute function app.audit()', t);
  end loop;
end $$;

-- ═════════════ Row Level Security ═════════════
do $$
declare r record;
begin
  for r in select * from (values
    ('services','services.read','services.write','services.write','services.write'),
    ('clients','clients.read','clients.write','clients.write',null),
    ('client_contacts','clients.read','clients.write','clients.write','clients.write'),
    ('client_business_metrics','clients.read','clients.write','clients.write','clients.write'),
    ('client_assets','clients.read','clients.write','clients.write','clients.write'),
    ('contracts','contracts.read','contracts.write','contracts.write','contracts.delete'),
    ('contract_versions','contracts.read',null,null,null),
    ('contract_services','contracts.read','contracts.write','contracts.write','contracts.write'),
    ('onboarding_templates','onboarding.read','onboarding.write','onboarding.write','onboarding.write'),
    ('onboarding_steps','onboarding.read','onboarding.write','onboarding.write','onboarding.write'),
    ('onboarding_instances','onboarding.read','onboarding.write','onboarding.write',null),
    ('onboarding_tasks','onboarding.read','onboarding.write','onboarding.write','onboarding.write'),
    ('meetings','meetings.read','meetings.write','meetings.write','meetings.write'),
    ('meeting_transcripts','meetings.read','meetings.write',null,'meetings.write'),
    ('audit_logs','audit.read',null,null,null)
  ) v(t, sel, ins, upd, del) loop
    execute format('alter table %I enable row level security', r.t);
    execute format('grant select on %I to authenticated', r.t);
    execute format('create policy sel on %I for select to authenticated using (organization_id in (select app.org_ids(%L)))', r.t, r.sel);
    if r.ins is not null then
      execute format('grant insert on %I to authenticated', r.t);
      execute format('create policy ins on %I for insert to authenticated with check (organization_id in (select app.org_ids(%L)))', r.t, r.ins);
    end if;
    if r.upd is not null then
      execute format('grant update on %I to authenticated', r.t);
      execute format('create policy upd on %I for update to authenticated using (organization_id in (select app.org_ids(%L))) with check (organization_id in (select app.org_ids(%L)))', r.t, r.upd, r.upd);
    end if;
    if r.del is not null then
      execute format('grant delete on %I to authenticated', r.t);
      execute format('create policy del on %I for delete to authenticated using (organization_id in (select app.org_ids(%L)))', r.t, r.del);
    end if;
  end loop;
end $$;

-- Arquivar/restaurar cliente exige clients.delete
create function app.clients_guard_archive() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.deleted_at is distinct from old.deleted_at and auth.uid() is not null and not app.has_perm(new.organization_id, 'clients.delete') then
    raise exception 'Sem permissão para arquivar clientes.' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger b_archive before update on clients for each row execute function app.clients_guard_archive();

alter table documents enable row level security;
grant select, insert, delete on documents to authenticated;
-- Documento ligado a contrato segue a permissão de contratos; logo segue a de clientes.
create policy sel on documents for select to authenticated using (
  (category = 'logo' and organization_id in (select app.org_ids('clients.read')))
  or (organization_id in (select app.org_ids('documents.read'))
      and ((contract_id is null and category not in ('contrato','aditivo','financeiro')) or organization_id in (select app.org_ids('contracts.read')))));
create policy ins on documents for insert to authenticated with check (organization_id in (select app.org_ids('documents.write')) and created_by = auth.uid());
create policy del on documents for delete to authenticated using (organization_id in (select app.org_ids('documents.write')));

alter table client_events enable row level security;
grant select, insert, delete on client_events to authenticated;
create policy sel on client_events for select to authenticated using (
  organization_id in (select app.org_ids('clients.read')) and (
    permission = 'clients.read'
    or (permission = 'contracts.read' and organization_id in (select app.org_ids('contracts.read')))
    or (permission = 'meetings.read' and organization_id in (select app.org_ids('meetings.read')))
    or (permission = 'documents.read' and organization_id in (select app.org_ids('documents.read')))));
create policy ins on client_events for insert to authenticated with check (
  source = 'manual' and created_by = auth.uid() and permission = 'clients.read'
  and kind in ('contato','nota','reclamacao','elogio','fora_escopo','upsell')
  and organization_id in (select app.org_ids('clients.write')));
create policy del on client_events for delete to authenticated using (
  source = 'manual' and created_by = auth.uid() and organization_id in (select app.org_ids('clients.write')));

alter table task_comments enable row level security;
grant select, insert, delete on task_comments to authenticated;
create policy sel on task_comments for select to authenticated using (organization_id in (select app.org_ids('onboarding.read')));
create policy ins on task_comments for insert to authenticated with check (created_by = auth.uid() and organization_id in (select app.org_ids('onboarding.write')));
create policy del on task_comments for delete to authenticated using (created_by = auth.uid() and organization_id in (select app.org_ids('onboarding.write')));

alter table organizations enable row level security;
grant select on organizations to authenticated;
grant update (name, settings) on organizations to authenticated;
create policy sel on organizations for select to authenticated using (id in (select app.member_org_ids()));
create policy upd on organizations for update to authenticated using (id in (select app.org_ids('settings.manage'))) with check (id in (select app.org_ids('settings.manage')));

alter table profiles enable row level security;
grant select on profiles to authenticated;
create policy sel on profiles for select to authenticated using (
  id = auth.uid() or id in (select m.user_id from organization_members m where m.organization_id in (select app.member_org_ids())));

alter table permissions enable row level security;
grant select on permissions to authenticated;
create policy sel on permissions for select to authenticated using (true);

alter table roles enable row level security;
grant select on roles to authenticated;
create policy sel on roles for select to authenticated using (organization_id in (select app.member_org_ids()));

alter table role_permissions enable row level security;
grant select, insert, delete on role_permissions to authenticated;
create policy sel on role_permissions for select to authenticated using (organization_id in (select app.member_org_ids()));
create policy ins on role_permissions for insert to authenticated with check (organization_id in (select app.owner_org_ids()));
create policy del on role_permissions for delete to authenticated using (organization_id in (select app.owner_org_ids()));

alter table organization_members enable row level security;
grant select, insert, update, delete on organization_members to authenticated;
create policy sel on organization_members for select to authenticated using (organization_id in (select app.member_org_ids()));
create policy ins on organization_members for insert to authenticated with check (organization_id in (select app.org_ids('team.manage')));
create policy upd on organization_members for update to authenticated using (organization_id in (select app.org_ids('team.manage'))) with check (organization_id in (select app.org_ids('team.manage')));
create policy del on organization_members for delete to authenticated using (organization_id in (select app.org_ids('team.manage')));

alter table saved_filters enable row level security;
grant select, insert, delete on saved_filters to authenticated;
create policy own on saved_filters for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and organization_id in (select app.member_org_ids()));
