# Arão Baltazar: gestão e acompanhamento de clientes

Gestão empresarial, comercial e operacional para assessorias de marketing. Fases 1 a 5 do projeto.

## Arquitetura

Next.js 16 + TypeScript (telas e backend no mesmo app) → PostgreSQL 16. Tudo em Docker.

| Camada | Onde | Papel |
|---|---|---|
| Telas | `src/app/(app)`, `src/features`, `src/components` | React, Tailwind, TanStack Query/Table, Recharts |
| Validação | `src/lib/domain.ts` | Esquemas Zod usados na tela **e** no backend |
| API | `src/app/api`, `src/lib/server` | Sessão, origem, empresa e tradução de erros |
| Regras e permissões | `db/migrations` | RLS, triggers, versionamento de contratos, auditoria |
| Indicadores | `contract_mrr_at`, `dashboard_facts` (SQL) e `src/lib/metrics.ts` | Fatos no banco, fórmulas em funções puras |

**Isolamento:** cada requisição abre uma transação com o papel `authenticated`, sem privilégio de ignorar RLS, e com o usuário em `request.jwt.claims`. Toda tabela tem `organization_id`, e as chaves estrangeiras são compostas: um registro não consegue apontar para outra empresa. As políticas usam `auth.uid()`, o mesmo contrato do Supabase, o que facilita uma migração futura.

## Regras de negócio

- **MRR:** mensalidades vigentes ÷ meses de cobrança, pelo histórico de versões do contrato. Reajuste vale da data efetiva em diante e não muda meses anteriores. Suspensos não contam. Implementação, variável, % sobre mídia e verba do cliente ficam de fora.
- **ARR:** MRR × 12. **Ticket médio:** MRR ÷ clientes com receita recorrente.
- **Churn de clientes:** perdidos da base inicial ÷ base inicial. **Churn de receita:** cancelamentos e reduções ÷ MRR inicial, por cliente, sem compensar com expansões.
- **Previsão:** contratada até o fim de cada contrato; renovação automática aparece separada, por ser premissa.
- **DRE por competência:** cobrança trimestral ou anual é reconhecida mês a mês. No regime de caixa, vale a data do pagamento.
- **Verba de mídia** tem categoria própria e nunca entra em receita, DRE, rentabilidade ou inadimplência.
- **Health Score:** critério sem dado não vira zero; o peso é redistribuído, e abaixo da cobertura mínima não há nota.
- Sem base para calcular → **Dados insuficientes**. Nunca divisão por zero.

## Instalação

```bash
docker compose up -d --build
docker compose logs app   # mostra o código de instalação do primeiro acesso
```

Aponte o domínio (HTTPS) para a porta 3000 do serviço `app` e abra `/setup`.

## Backup

O serviço `solarius-backup` grava banco e arquivos todo dia no volume `backups` e mantém 14 dias. Copie também para fora da VPS.

```bash
# restaurar em um banco vazio
docker compose stop app
docker compose exec solarius-db psql -U postgres -c 'drop database solarius with (force)' -c 'create database solarius'
docker compose run --rm -v ./:/x solarius-backup sh -c 'PGPASSWORD=$(cat /secrets/db_password) pg_restore -h solarius-db -U postgres -d solarius /backups/db_DATA.dump'
docker compose start app
```

## Desenvolvimento e testes

Requer Node 22 e um PostgreSQL 16 local (`TEST_DATABASE_URL`, padrão `postgres://postgres@localhost:5433/postgres`).

```bash
npm ci && npm run typecheck
npm test          # fórmulas, validações, RLS, permissões e regras financeiras em banco real
npm run test:e2e  # percurso completo no navegador (E2E_URL e SETUP_CODE_FILE)
```

Cada arquivo de `tests/e2e` exige um banco recém-criado. `modulos` e `jornada` usam `node tests/e2e/mock.mjs` com `OPENAI_BASE_URL=http://localhost:4010/v1`, `META_BASE_URL`, `GOOGLE_BASE_URL`, `CEP_BASE_URL` e `CNPJ_BASE_URL` em `http://localhost:4010`, `AUTENTIQUE_BASE_URL=http://localhost:4010/autentique` e `JOBS_INTERVAL_MS=2000`.

## Jornada do cliente

Cada cliente tem um link permanente, `/c/<token>`, sem senha. A tela muda conforme a fase (`phaseOf` em `src/lib/journey.ts`): diagnóstico → proposta → dados → contrato → reunião → resultados. O token é a credencial: pode ser trocado em **Vendas**, e CPF/CNPJ aparecem mascarados.

- **Contrato:** modelo com campos `{{ }}` em Configurações, PDF gerado no servidor, assinatura pela Autentique com o botão no próprio link do cliente. Com "Gerar e enviar sozinho" ligado na integração, sai assim que o cliente preenche os dados (`src/lib/server/send-contract.ts`). O status vem sempre de consulta à API, nunca do conteúdo do aviso recebido em `/api/public/autentique/<chave>`.
- **Reunião:** com o Google conectado, os horários são os eventos chamados "Disponível" na agenda principal, menos o que estiver ocupado. Em Configurações dá para trocar por dias e horas fixos, que também valem sem o Google.
- **CNPJ:** BrasilAPI, Minha Receita e CNPJ.ws são consultados juntos; basta um responder.
- **Preenchimento automático:** ViaCEP e BrasilAPI. Se falharem, o cliente digita.

O menu mostra só o essencial; o restante aparece em **Configurações → Avançado**.

## Rotinas

O próprio `app` executa a cada 30 segundos (`src/lib/server/jobs.ts`): lançamentos do mês, sincronização da Meta, Health Score, alertas, automações e webhooks. As rotinas diárias rodam uma vez por dia por empresa.

## Integrações

Conecte em **Integrações**: OpenAI, Anthropic e Meta Ads. As chaves são cifradas (AES-256-GCM) e nunca voltam para a tela. As demais ferramentas usam o n8n:

- **Entrada:** `GET /api/v1/clients`, `POST /api/v1/leads`, `POST /api/v1/performance` com `Authorization: Bearer <chave>`.
- **Saída:** webhooks por evento, assinados em `x-solarius-signature: sha256=<HMAC do corpo>`, com novas tentativas em 1, 5, 30 e 120 minutos.

A IA só lê dados, com as permissões de quem pergunta. Tarefas sugeridas dependem de confirmação na tela.

## Clientes de teste

Podem ser criados no primeiro acesso ou em **Configurações**. Contratos: R$ 3.000 mensal, R$ 4.500 trimestral, R$ 2.000 reajustado para R$ 2.500 e R$ 1.800 cancelado. **MRR esperado: R$ 7.000,00.** A remoção apaga só o que está marcado como teste.
