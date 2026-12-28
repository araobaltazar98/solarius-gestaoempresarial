-- Trava de envio: impede que o contrato saia duas vezes (envio automático e clique do gestor ao mesmo tempo)
alter table journeys add column sending_at timestamptz;
