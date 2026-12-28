-- ═════════════ Jornada do cliente: um link permanente, do diagnóstico aos resultados ═════════════
create table journeys (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references organizations(id) on delete cascade,
  opportunity_id uuid unique, client_id uuid unique, token text not null unique,
  briefing jsonb not null default '{}', briefing_at timestamptz,
  proposal_id uuid, proposal_viewed_at timestamptz, proposal_answer text check (proposal_answer in ('aprovada','duvida')), proposal_answer_at timestamptz, question text,
  lost_detail text,
  contract_data jsonb not null default '{}', data_at timestamptz,
  contract_id uuid, contract_text text, contract_document_id uuid, contract_status text not null default 'nenhum' check (contract_status in ('nenhum','enviado','assinado','recusado')),
  sign_provider text check (sign_provider in ('autentique','manual')), sign_external_id text, sign_email text, sign_link text, sign_checked_at timestamptz, sent_at timestamptz, signed_at timestamptz, owner_signed_at timestamptz,
  meeting_id uuid, google_event_id text, live_at timestamptz,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique (organization_id, id),
  check (opportunity_id is not null or client_id is not null),
  foreign key (organization_id, opportunity_id) references opportunities(organization_id, id) on delete cascade,
  foreign key (organization_id, client_id) references clients(organization_id, id) on delete cascade,
  foreign key (organization_id, proposal_id) references proposals(organization_id, id) on delete set null (proposal_id),
  foreign key (organization_id, contract_id) references contracts(organization_id, id) on delete set null (contract_id),
  foreign key (organization_id, contract_document_id) references documents(organization_id, id) on delete set null (contract_document_id),
  foreign key (organization_id, meeting_id) references meetings(organization_id, id) on delete set null (meeting_id));
create index on journeys(organization_id, created_at desc);
create index on journeys(sign_external_id) where contract_status = 'enviado';
select app.std_rls('journeys', 'clients.read', 'pipeline.write', 'pipeline.write', 'pipeline.write');
select app.std_triggers('journeys', false);

alter table integrations drop constraint integrations_provider_check;
alter table integrations add constraint integrations_provider_check check (provider in ('openai','anthropic','meta_ads','autentique','google_calendar'));

-- Quem recebe os avisos da jornada: o responsável pela oportunidade ou o proprietário
create function app.journey_owner(j uuid) returns uuid language sql stable security definer set search_path = public, app as $$
  select coalesce((select o.owner_id from opportunities o where o.id = x.opportunity_id), (select c.owner_id from clients c where c.id = x.client_id),
    (select m.user_id from organization_members m join roles r on r.id = m.role_id where m.organization_id = x.organization_id and r.key = 'proprietario' and m.status = 'ativo' order by m.created_at limit 1)) from journeys x where x.id = j
$$;
create function app.journey_event(j uuid, ev text, title text, body text) returns void language plpgsql security definer set search_path = public, app as $$
declare x record;
begin
  select t.organization_id, t.client_id, t.token, coalesce(c.trade_name, o.company) company, o.phone, o.email, o.decision_maker into x
    from journeys t left join clients c on c.id = t.client_id left join opportunities o on o.id = t.opportunity_id where t.id = j;
  perform app.notify(x.organization_id, app.journey_owner(j), title, body, '/vendas/' || j);
  perform app.emit(x.organization_id, ev, jsonb_build_object('journey_id', j, 'client_id', x.client_id, 'empresa', x.company, 'contato', x.decision_maker, 'telefone', x.phone, 'email', x.email, 'caminho', '/c/' || x.token, 'detalhe', body));
end $$;
revoke all on function app.journey_event, app.journey_owner from public;
grant execute on function app.journey_event, app.journey_owner to solarius_system;

-- Mantém o funil antigo coerente com a jornada, sem o usuário mover cartões
create function app.journey_stage(p_opp uuid, p_name text) returns void language sql set search_path = public, app as $$
  update opportunities o set stage_id = s.id from pipeline_stages s, pipeline_stages cur
  where o.id = p_opp and cur.id = o.stage_id and cur.kind = 'aberto' and s.organization_id = o.organization_id and s.kind = 'aberto' and s.name = p_name and s.id <> o.stage_id
$$;
grant execute on function app.journey_stage to authenticated, solarius_system;

create function journey_create(org uuid, p_token text, p_company text, p_contact text, p_phone text, p_email text) returns uuid language plpgsql set search_path = public, app as $$
declare oid uuid; jid uuid;
begin
  insert into opportunities(organization_id, stage_id, company, decision_maker, phone, email, owner_id)
    select org, s.id, p_company, p_contact, p_phone, p_email, auth.uid() from pipeline_stages s where s.organization_id = org and s.kind = 'aberto' order by s.position limit 1 returning id into oid;
  if oid is null then raise exception 'Você não tem permissão para esta ação.' using errcode = '42501'; end if;
  insert into journeys(organization_id, opportunity_id, token) values (org, oid, p_token) returning id into jid;
  return jid;
end $$;

-- Cliente que já existia: o link abre direto no acompanhamento se já houver contrato ativo
create function journey_for_client(org uuid, p_client uuid, p_token text) returns uuid language plpgsql set search_path = public, app as $$
declare jid uuid; k uuid; o uuid;
begin
  select id into jid from journeys where organization_id = org and client_id = p_client; if jid is not null then return jid; end if;
  if not exists (select 1 from clients where id = p_client and organization_id = org and deleted_at is null) then raise exception 'Cliente não encontrado.' using errcode = '23514'; end if;
  select id into k from contracts where client_id = p_client and status = 'ativo' order by created_at desc limit 1;
  select x.id into o from opportunities x where x.client_id = p_client and not exists (select 1 from journeys j where j.opportunity_id = x.id) order by x.created_at desc limit 1;
  insert into journeys(organization_id, client_id, opportunity_id, token, contract_id, data_at, contract_status, signed_at, live_at)
    values (org, p_client, o, p_token, k, case when k is not null then now() end, case when k is not null then 'assinado' else 'nenhum' end, case when k is not null then now() end, case when k is not null then now() end) returning id into jid;
  return jid;
end $$;

create function journey_convert(org uuid, p_id uuid) returns uuid language plpgsql set search_path = public, app as $$
declare j journeys; p proposals; o opportunities; cid uuid; b jsonb;
begin
  select * into j from journeys where id = p_id and organization_id = org for update;
  if j.id is null or j.opportunity_id is null then raise exception 'Jornada não encontrada.' using errcode = '23514'; end if;
  if j.client_id is not null then return j.client_id; end if;
  select * into p from proposals where id = j.proposal_id;
  if p.id is not null then update opportunities set monthly_value = p.monthly_total, one_time_value = nullif(p.one_time_total, 0) where id = j.opportunity_id; update proposals set status = 'aceita' where id = p.id and status <> 'aceita'; end if;
  cid := convert_opportunity(org, j.opportunity_id, null, app.today());
  if exists (select 1 from journeys where client_id = cid) then raise exception 'Já existe um cliente com este nome e com link próprio. Ajuste o nome da empresa antes de converter.' using errcode = '23514'; end if;
  b := j.briefing;
  update clients set avg_ticket = coalesce(avg_ticket, (b ->> 'ticket')::numeric), website = coalesce(website, nullif(b ->> 'site', '')), instagram = coalesce(instagram, nullif(b ->> 'instagram', '')), crm_used = coalesce(crm_used, nullif(b ->> 'crm_qual', '')) where id = cid;
  update journeys set client_id = cid, contract_id = (select id from contracts where client_id = cid and status = 'rascunho' order by created_at desc limit 1) where id = p_id;
  return cid;
end $$;

create function journey_decline(org uuid, p_id uuid, p_reason text, p_detail text) returns void language plpgsql set search_path = public, app as $$
declare o uuid; s uuid;
begin
  select opportunity_id into o from journeys where id = p_id and organization_id = org and client_id is null;
  if o is null then raise exception 'Só é possível recusar antes da conversão.' using errcode = '23514'; end if;
  select id into s from pipeline_stages where organization_id = org and kind = 'perdido';
  update opportunities set stage_id = s, lost_reason = p_reason where id = o; if not found then raise exception 'Você não tem permissão para esta ação.' using errcode = '42501'; end if;
  update proposals set status = 'recusada' where opportunity_id = o and status = 'enviada';
  update journeys set lost_detail = p_detail where id = p_id;
end $$;
create function journey_reopen(org uuid, p_id uuid) returns void language plpgsql set search_path = public, app as $$
declare o uuid;
begin
  select opportunity_id into o from journeys where id = p_id and organization_id = org and client_id is null;
  update opportunities set stage_id = (select id from pipeline_stages where organization_id = org and kind = 'aberto' order by position limit 1) where id = o; if not found then raise exception 'Você não tem permissão para esta ação.' using errcode = '42501'; end if;
  update journeys set lost_detail = null, proposal_answer = null, proposal_answer_at = null, question = null where id = p_id;
  update proposals set status = 'enviada' where id = (select proposal_id from journeys where id = p_id) and status = 'recusada';
end $$;
revoke all on function journey_create, journey_for_client, journey_convert, journey_decline, journey_reopen from public;
grant execute on function journey_create, journey_for_client, journey_convert, journey_decline, journey_reopen to authenticated, solarius_system;
