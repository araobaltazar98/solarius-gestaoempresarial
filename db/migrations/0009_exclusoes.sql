-- Exclusão de contrato direto da tela, inclusive os que já valeram (só o proprietário). O que já foi recebido continua no financeiro.
create function remove_contract(org uuid, p_id uuid) returns void language plpgsql security definer set search_path = public, app as $$
declare st text;
begin
  select status into st from contracts where id = p_id and organization_id = org;
  if st is null or not app.has_perm(org, 'contracts.delete') then raise exception 'Você não tem permissão para esta ação.' using errcode = '42501'; end if;
  if st not in ('rascunho','em_negociacao','aguardando_assinatura') and org not in (select app.owner_org_ids()) then raise exception 'Só o proprietário pode excluir um contrato que já valeu.' using errcode = '42501'; end if;
  delete from financial_transactions where organization_id = org and contract_id = p_id and auto_key is not null and status = 'aberto';
  update journeys set contract_status = 'nenhum', contract_text = null, sign_provider = null, sign_external_id = null, sign_link = null, sent_at = null, signed_at = null, owner_signed_at = null, sign_checked_at = null where organization_id = org and contract_id = p_id;
  perform set_config('app.purging', 'on', true);
  delete from contracts where id = p_id and organization_id = org;
  perform set_config('app.purging', '', true);
end $$;
revoke all on function remove_contract from public;
grant execute on function remove_contract to authenticated;
