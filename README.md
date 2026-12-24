# Solarius OS

Gestão empresarial, comercial e operacional para assessorias de marketing. **Fase 1 (fundação e MVP).**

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

## Próximas fases

2. Financeiro, DRE, rentabilidade, tarefas, horas, pipeline, agenda · 3. Performance, Health Score, alertas · 4. Integrações, IA, automações, webhooks · 5. SaaS: portal do cliente, planos, marca própria
