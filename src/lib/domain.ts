import { z } from "zod";

// ───────── Opções (fonte única para telas, validação e rótulos) ─────────
export type Option = { value: string; label: string; tone?: Tone };
export type Tone = "green" | "red" | "amber" | "gold" | "gray" | "blue";
const o = (list: [string, string, Tone?][]): Option[] => list.map(([value, label, tone]) => ({ value, label, tone }));

export const CLIENT_STATUS = o([["onboarding", "Onboarding", "blue"], ["ativo", "Ativo", "green"], ["pausado", "Pausado", "amber"], ["inativo", "Inativo", "gray"], ["cancelado", "Cancelado", "red"]]);
export const CONTRACT_STATUS = o([["rascunho", "Rascunho", "gray"], ["em_negociacao", "Em negociação", "blue"], ["aguardando_assinatura", "Aguardando assinatura", "blue"], ["ativo", "Ativo", "green"], ["suspenso", "Suspenso", "amber"], ["encerrado", "Encerrado", "gray"], ["cancelado", "Cancelado", "red"]]);
export const CONTRACT_EFFECTIVE = [...CONTRACT_STATUS, ...o([["proximo_vencimento", "Próximo do vencimento", "amber"], ["vencido", "Vencido", "red"]])];
export const CONTRACT_TYPE = o([["recorrente", "Recorrente"], ["projeto", "Projeto"], ["consultoria", "Consultoria"], ["outro", "Outro"]]);
export const INTERVALS = o([["1", "Mensal"], ["2", "Bimestral"], ["3", "Trimestral"], ["6", "Semestral"], ["12", "Anual"]]);
export const PAYMENT = o([["pix", "Pix"], ["boleto", "Boleto"], ["cartao", "Cartão"], ["transferencia", "Transferência"], ["outro", "Outro"]]);
export const ADJUST = o([["ipca", "IPCA"], ["igpm", "IGP-M"], ["inpc", "INPC"], ["fixo", "Percentual fixo"], ["nenhum", "Sem reajuste"]]);
export const CHANGE_KIND = o([["alteracao", "Alteração"], ["reajuste", "Reajuste"], ["aditivo", "Aditivo"]]);
export const VERSION_KIND = [...CHANGE_KIND, ...o([["inicial", "Versão inicial"], ["status", "Mudança de status"]])];
export const PERIODICITY = o([["mensal", "Mensal"], ["trimestral", "Trimestral"], ["semestral", "Semestral"], ["anual", "Anual"], ["avulso", "Avulso"]]);
export const DELIVERY = o([["interno", "Interno", "gray"], ["terceirizado", "Terceirizado", "amber"], ["parceiro", "Parceiro", "blue"]]);
export const ACTIVE = o([["ativo", "Ativo", "green"], ["inativo", "Inativo", "gray"]]);
export const MEMBER_STATUS = o([["ativo", "Ativo", "green"], ["suspenso", "Suspenso", "red"]]);
export const CHANNEL = o([["whatsapp", "WhatsApp"], ["telefone", "Telefone"], ["email", "E-mail"], ["reuniao", "Reunião"]]);
export const COMPANY_SIZE = o([["mei", "MEI"], ["me", "Microempresa"], ["epp", "Pequeno porte"], ["medio", "Médio porte"], ["grande", "Grande porte"]]);
export const BUSINESS_MODEL = o([["servicos", "Serviços"], ["varejo", "Varejo físico"], ["ecommerce", "E-commerce"], ["infoproduto", "Infoproduto"], ["b2b", "B2B"], ["franquia", "Franquia"], ["outro", "Outro"]]);
export const PLATFORMS = o([["meta", "Meta Ads"], ["google", "Google Ads"], ["tiktok", "TikTok Ads"], ["linkedin", "LinkedIn Ads"], ["outras", "Outras"]]);
export const ASSET_TYPE = o([["meta_bm", "Meta Business Manager"], ["meta_ad_account", "Meta: conta de anúncios"], ["meta_pixel", "Meta: Pixel/Dataset"], ["google_ads", "Google Ads"], ["ga4", "Google Analytics 4"], ["gtm", "Google Tag Manager"], ["tiktok_ads", "TikTok Ads"], ["linkedin_ads", "LinkedIn Ads"], ["whatsapp_business", "WhatsApp Business"], ["site", "Site"], ["landing_page", "Landing page"], ["dominio", "Domínio"], ["crm", "CRM"], ["outro", "Outro"]]);
export const ACCESS = o([["pendente", "Pendente", "amber"], ["solicitado", "Solicitado", "blue"], ["concedido", "Concedido", "green"], ["sem_acesso", "Sem acesso", "red"], ["nao_aplicavel", "Não aplicável", "gray"]]);
export const EVENT_MANUAL = o([["contato", "Contato", "blue"], ["nota", "Nota", "gray"], ["reclamacao", "Reclamação", "red"], ["elogio", "Elogio", "green"], ["fora_escopo", "Pedido fora do escopo", "amber"], ["upsell", "Oportunidade de upsell", "gold"]]);
export const EVENT_KIND = [...EVENT_MANUAL, ...o([["status", "Status", "blue"], ["contrato", "Contrato", "gold"], ["reuniao", "Reunião", "blue"], ["onboarding", "Onboarding", "green"], ["documento", "Documento", "gray"], ["cadastro", "Cadastro", "gray"]])];
export const TASK_STATUS = o([["pendente", "Pendente", "gray"], ["em_andamento", "Em andamento", "blue"], ["bloqueada", "Bloqueada", "red"], ["concluida", "Concluída", "green"], ["nao_aplicavel", "Não aplicável", "gray"]]);
export const PRIORITY = o([["baixa", "Baixa", "gray"], ["media", "Média", "blue"], ["alta", "Alta", "amber"], ["urgente", "Urgente", "red"]]);
export const RESPONSIBILITY = o([["agencia", "Agência", "gold"], ["cliente", "Cliente", "blue"]]);
export const ONBOARDING_STATUS = o([["em_andamento", "Em andamento", "blue"], ["concluido", "Concluído", "green"], ["cancelado", "Cancelado", "gray"]]);
export const MEETING_TYPE = o([["kickoff", "Kickoff"], ["acompanhamento", "Acompanhamento"], ["estrategica", "Estratégica"], ["resultado", "Resultados"], ["comercial", "Comercial"], ["retencao", "Retenção"], ["outra", "Outra"]]);
export const MEETING_STATUS = o([["agendada", "Agendada", "blue"], ["realizada", "Realizada", "green"], ["cancelada", "Cancelada", "gray"]]);
export const DOC_CATEGORY = o([["contrato", "Contrato"], ["aditivo", "Aditivo"], ["briefing", "Briefing"], ["relatorio", "Relatório"], ["criativo", "Criativo"], ["financeiro", "Financeiro"], ["acesso", "Acessos"], ["reuniao", "Reunião"], ["outro", "Outro"]]);

// ───────── Fases 2 a 5 ─────────
export const TX_KIND = o([["receita", "Receita", "green"], ["despesa", "Despesa", "amber"]]);
export const TX_STATUS = o([["aberto", "Em aberto", "blue"], ["pago", "Pago", "green"], ["atrasado", "Atrasado", "red"], ["cancelado", "Cancelado", "gray"]]);
export const DRE_GROUP = o([["receita_recorrente", "Receita recorrente"], ["receita_avulsa", "Receita avulsa"], ["impostos", "Impostos"], ["terceiros", "Terceiros"], ["comissoes", "Comissões"], ["custo_variavel", "Outros custos variáveis"], ["folha", "Folha de pagamento"], ["pro_labore", "Pró-labore"], ["ferramentas", "Ferramentas"], ["despesa_fixa", "Despesas fixas"], ["marketing_vendas", "Marketing e vendas (aquisição)"], ["nao_operacional", "Não operacional"], ["verba_midia", "Verba de mídia do cliente (fora do DRE)"]]);
export const WORK_STATUS = o([["a_fazer", "A fazer", "gray"], ["em_andamento", "Em andamento", "blue"], ["em_revisao", "Em revisão", "amber"], ["concluida", "Concluída", "green"], ["cancelada", "Cancelada", "gray"]]);
export const RECURRENCE = o([["nenhuma", "Não se repete"], ["semanal", "Toda semana"], ["quinzenal", "A cada 15 dias"], ["mensal", "Todo mês"]]);
export const PROJECT_STATUS = o([["planejado", "Planejado", "gray"], ["ativo", "Ativo", "green"], ["pausado", "Pausado", "amber"], ["concluido", "Concluído", "blue"], ["cancelado", "Cancelado", "gray"]]);
export const PROPOSAL_STATUS = o([["rascunho", "Rascunho", "gray"], ["enviada", "Enviada", "blue"], ["aceita", "Aceita", "green"], ["recusada", "Recusada", "red"]]);
export const STAGE_KIND = o([["aberto", "Em aberto"], ["ganho", "Ganho"], ["perdido", "Perdido"]]);
export const PERF_SOURCE = o([["manual", "Manual"], ["csv", "CSV"], ["api", "API"], ["meta", "Meta Ads"]]);
export const TARGET_METRIC = o([["investment", "Investimento"], ["leads", "Leads"], ["qualified_leads", "Leads qualificados"], ["appointments", "Agendamentos"], ["attendances", "Comparecimentos"], ["sales", "Vendas"], ["revenue", "Receita atribuída"], ["cpl", "CPL"], ["cpql", "CPQL"], ["cpa", "Custo por agendamento"], ["cac", "CAC"], ["roas", "ROAS"], ["ctr", "CTR (%)"], ["cpc", "CPC"], ["cpm", "CPM"]]);
export const HEALTH = o([["performance", "Performance"], ["satisfacao", "Satisfação"], ["adimplencia", "Adimplência"], ["engajamento", "Engajamento"], ["entregas", "Entregas"], ["relacionamento", "Relacionamento"]]);
export const RETENTION_STATUS = o([["aberto", "Em andamento", "blue"], ["recuperado", "Recuperado", "green"], ["perdido", "Perdido", "red"]]);
export const SEVERITY = o([["critico", "Crítico", "red"], ["atencao", "Atenção", "amber"], ["info", "Informativo", "blue"]]);
export const ALERT_KIND = o([["contrato", "Contratos"], ["financeiro", "Financeiro"], ["onboarding", "Onboarding"], ["tarefa", "Tarefas"], ["comercial", "Comercial"], ["risco", "Risco de cancelamento"]]);
export const EVENTS = o([["cliente.criado", "Cliente cadastrado"], ["cliente.status", "Status do cliente mudou"], ["contrato.ativado", "Contrato ativado"], ["onboarding.concluido", "Onboarding concluído"], ["oportunidade.criada", "Oportunidade criada"], ["oportunidade.ganho", "Oportunidade ganha"], ["oportunidade.perdido", "Oportunidade perdida"], ["reuniao.realizada", "Reunião realizada"], ["tarefa.concluida", "Tarefa concluída"], ["pesquisa.respondida", "Pesquisa respondida"], ["alerta.criado", "Alerta criado"], ["jornada.diagnostico", "Cliente respondeu ao diagnóstico"], ["jornada.proposta_vista", "Cliente abriu a proposta"], ["jornada.aprovada", "Cliente aprovou a proposta"], ["jornada.duvida", "Cliente tem dúvida na proposta"], ["jornada.dados", "Cliente preencheu os dados"], ["jornada.assinado", "Contrato assinado"], ["jornada.recusado", "Contrato recusado"], ["jornada.reuniao", "Cliente marcou a reunião"]]);
export const SCHEDULES = o([["agenda.semanal", "Toda segunda-feira"], ["agenda.mensal", "Todo dia 1º"]]);
export const ACTIONS = o([["criar_tarefa", "Criar tarefa"], ["notificar", "Notificar alguém"], ["enviar_relatorio", "Enviar resumo por e-mail"]]);
export const ALLOCATION = o([["receita", "Proporcional à receita"], ["horas", "Proporcional às horas"], ["igual", "Dividido igualmente"]]);
export const PROFIT_FLAGS: Record<string, [string, Tone]> = { deficitario: ["Deficitário", "red"], reajuste: ["Avaliar reajuste", "amber"], horas: ["Excesso de horas", "amber"], escopo: ["Desvio de escopo", "amber"] };
export const healthTone = (s: number | null | undefined): Option => (s == null ? { value: "", label: "Dados insuficientes", tone: "gray" } : s >= 80 ? { value: "s", label: "Saudável", tone: "green" } : s >= 60 ? { value: "a", label: "Atenção", tone: "amber" } : s >= 40 ? { value: "r", label: "Risco elevado", tone: "red" } : { value: "c", label: "Crítico", tone: "red" });

export const label = (opts: Option[], v?: string | number | null) => opts.find((x) => x.value === String(v))?.label ?? (v == null ? "" : String(v));

// ───────── Tipos de campo com mensagens em português ─────────
const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : v);
const text = (max = 5000) => z.preprocess(blank, z.string().trim().max(max, `Máximo de ${max} caracteres.`).nullish());
const req = (name: string, max = 160) => z.string(`${name} é obrigatório.`).trim().min(2, `${name}: informe ao menos 2 caracteres.`).max(max, `${name}: máximo de ${max} caracteres.`);
export function parseNumber(v: unknown): unknown {
  if (typeof v !== "string") return v;
  const s = v.replace(/R\$|%|\s/g, "");
  if (s === "") return null;
  if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) return Number(s.replaceAll(".", "")); // 12.500 = doze mil e quinhentos
  const n = Number(s.includes(",") ? s.replaceAll(".", "").replace(",", ".") : s);
  return Number.isFinite(n) ? n : v;
}
const num = (min: number, max: number, msg = "Número inválido.") => z.preprocess(parseNumber, z.number(msg).min(min, msg).max(max, msg).nullish());
const money = num(0, 999_999_999_999, "Valor inválido.");
const int = (min: number, max: number) => z.preprocess(parseNumber, z.number("Número inválido.").int("Use um número inteiro.").min(min, `Mínimo ${min}.`).max(max, `Máximo ${max}.`).nullish());
const date = z.preprocess(blank, z.iso.date("Data inválida.").nullish());
const datetime = z.preprocess(blank, z.string().refine((v) => !Number.isNaN(Date.parse(v)), "Data e hora inválidas.").nullish());
const uuid = z.preprocess(blank, z.uuid("Seleção inválida.").nullish());
const reqUuid = (msg: string) => z.uuid(msg);
const pick = (opts: Option[]) => z.enum(opts.map((x) => x.value) as [string, ...string[]], "Selecione uma opção.");
const optPick = (opts: Option[]) => z.preprocess(blank, pick(opts).nullish());
const url = z.preprocess((v) => { const s = blank(v); return typeof s === "string" && !/^https?:\/\//i.test(s) ? "https://" + s.trim() : s; }, z.url({ protocol: /^https?$/, error: "Endereço inválido." }).max(2000).nullish());
const email = z.preprocess(blank, z.email("E-mail inválido.").max(200).nullish());

export function validTaxId(v: string) {
  const s = v.toUpperCase();
  if (/^\d{11}$/.test(s)) {
    if (/^(\d)\1+$/.test(s)) return false;
    const d = (n: number) => { let t = 0; for (let i = 0; i < n; i++) t += Number(s[i]) * (n + 1 - i); return ((t * 10) % 11) % 10; };
    return d(9) === Number(s[9]) && d(10) === Number(s[10]);
  }
  if (/^[0-9A-Z]{12}\d{2}$/.test(s)) { // aceita o CNPJ alfanumérico
    if (/^(.)\1+$/.test(s)) return false;
    const d = (n: number) => { let t = 0, w = n - 7; for (let i = 0; i < n; i++) { t += (s.charCodeAt(i) - 48) * w; w = w === 2 ? 9 : w - 1; } const r = t % 11; return r < 2 ? 0 : 11 - r; };
    return d(12) === Number(s[12]) && d(13) === Number(s[13]);
  }
  return false;
}
const taxId = z.preprocess((v) => { const s = blank(v); return typeof s === "string" ? s.replace(/[^0-9a-z]/gi, "").toUpperCase() : s; }, z.string().refine(validTaxId, "CNPJ/CPF inválido.").nullish());

const reqMoney = z.preprocess(parseNumber, z.number("Informe o valor.").gt(0, "Informe um valor maior que zero.").max(999_999_999, "Valor alto demais."));
const reqMoney0 = z.preprocess((v) => parseNumber(v) ?? 0, z.number("Valor inválido.").min(0, "Valor inválido.").max(999_999_999, "Valor alto demais."));
const reqDate = (msg: string) => z.iso.date(msg);
const monthDate = z.preprocess((v) => (typeof v === "string" && /^\d{4}-\d{2}/.test(v) ? v.slice(0, 7) + "-01" : v), z.iso.date("Informe o mês."));
/** "1:30", "1h30", "1,5" ou "90min" → minutos */
export function parseDuration(v: unknown): unknown {
  if (typeof v !== "string") return v;
  const s = v.trim().toLowerCase(); let m = /^(\d{1,2})\s*[:h]\s*(\d{1,2})?$/.exec(s);
  if (m) return Number(m[2] ?? 0) < 60 ? Number(m[1]) * 60 + Number(m[2] ?? 0) : v;
  if ((m = /^(\d+)\s*min$/.exec(s))) return Number(m[1]);
  return /^\d+([.,]\d+)?$/.test(s) ? Math.round(Number(s.replace(",", ".")) * 60) : v;
}

// ───────── Esquemas ─────────
export const schemas = {
  clients: z.object({
    trade_name: req("Nome fantasia"), legal_name: text(200), tax_id: taxId, niche: text(80), sub_niche: text(80),
    business_model: optPick(BUSINESS_MODEL), company_size: optPick(COMPANY_SIZE), address: text(300), city: text(100), state: text(40), country: text(60),
    website: url, instagram: text(100), social_links: text(1000), source: text(100), owner_id: uuid, status: pick(CLIENT_STATUS),
    relationship_start: date, ended_on: date, cancel_reason: text(1000), avg_monthly_revenue: money, avg_ticket: money, contribution_margin_pct: num(-100, 100, "Percentual entre -100 e 100."),
    service_capacity: text(), products_services: text(), operating_region: text(), target_audience: text(), differentials: text(), competitors: text(), business_goals: text(), sales_targets: text(), challenges: text(),
    media_budget_monthly: money, media_budget_by_platform: z.record(z.enum(PLATFORMS.map((p) => p.value) as [string, ...string[]]), z.number().min(0).nullish()).transform((r) => Object.fromEntries(Object.entries(r).filter(([, v]) => v))).or(z.object({})),
    crm_used: text(200), landing_pages: text(), tracking_setup: text(), notes: text(), deleted_at: datetime, logo_document_id: uuid,
  }),
  client_contacts: z.object({ client_id: reqUuid("Cliente inválido."), name: req("Nome"), job_title: text(120), phone: text(40), whatsapp: text(40), email, preferred_channel: optPick(CHANNEL), is_decision_maker: z.boolean().nullish().transform((v) => v ?? false), notes: text() }),
  client_business_metrics: z.object({ client_id: reqUuid("Cliente inválido."), month: z.preprocess((v) => (typeof v === "string" && /^\d{4}-\d{2}/.test(v) ? v.slice(0, 7) + "-01" : v), z.iso.date("Mês inválido.")), revenue: money, media_spend: money, notes: text(500) }),
  client_assets: z.object({ client_id: reqUuid("Cliente inválido."), asset_type: pick(ASSET_TYPE), name: text(160), external_id: text(160), url, access_status: pick(ACCESS), notes: text(1000) }),
  client_events: z.object({ client_id: reqUuid("Cliente inválido."), kind: pick(EVENT_MANUAL), title: req("Título", 200), description: text(), occurred_at: datetime.transform((v) => v ?? new Date().toISOString()) }),
  services: z.object({ name: req("Nome"), category: text(80), description: text(), reference_price: money, estimated_cost: money, estimated_hours: num(0, 99999), periodicity: pick(PERIODICITY), delivery_mode: pick(DELIVERY), deliverables: text(), scope_limits: text(), sla: text(1000), owner_id: uuid, status: pick(ACTIVE) }),
  contracts: z.object({
    client_id: reqUuid("Selecione o cliente."), number: z.preprocess((v) => v ?? "", z.string().trim().max(40)), contract_type: pick(CONTRACT_TYPE), status: pick(CONTRACT_STATUS),
    signed_on: date, start_date: date, end_date: date, loyalty_months: int(0, 120), recurring_amount: z.preprocess((v) => parseNumber(v) ?? 0, z.number("Valor inválido.").min(0, "Valor inválido.").max(999_999_999)),
    billing_interval_months: z.preprocess((v) => Number(v), z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(6), z.literal(12)], "Selecione a periodicidade.")),
    setup_fee: money, variable_terms: text(), media_fee_pct: num(0, 100, "Percentual entre 0 e 100."), payment_method: optPick(PAYMENT), due_day: int(1, 31), adjustment_index: optPick(ADJUST), adjustment_pct: num(-100, 1000), next_adjustment_on: date,
    auto_renew: z.boolean().nullish().transform((v) => v ?? false), notice_days: int(0, 365), termination_fee: text(500), terminated_on: date, termination_reason: text(1000), notes: text(),
    change_effective_on: date, change_kind: optPick(CHANGE_KIND), change_note: text(500),
  }),
  contract_services: z.object({ contract_id: reqUuid("Contrato inválido."), service_id: reqUuid("Selecione o serviço."), agreed_price: money, scope_notes: text() }),
  onboarding_templates: z.object({ name: req("Nome"), description: text(500), is_active: z.boolean().nullish().transform((v) => v ?? true) }),
  onboarding_steps: z.object({ template_id: reqUuid("Modelo inválido."), stage: req("Etapa", 80), stage_position: int(0, 999).transform((v) => v ?? 0), title: req("Tarefa", 200), position: int(0, 9999).transform((v) => v ?? 0), due_offset_days: int(0, 365).transform((v) => v ?? 7), responsibility: pick(RESPONSIBILITY), priority: pick(PRIORITY) }),
  onboarding_instances: z.object({ owner_id: uuid, status: pick(ONBOARDING_STATUS) }),
  onboarding_tasks: z.object({ instance_id: reqUuid("Onboarding inválido."), stage: req("Etapa", 80), stage_position: int(0, 999).transform((v) => v ?? 0), title: req("Tarefa", 200), description: text(), position: int(0, 9999).transform((v) => v ?? 0), responsibility: pick(RESPONSIBILITY), priority: pick(PRIORITY), status: pick(TASK_STATUS), assignee_id: uuid, due_on: date, blocked_reason: text(500), depends_on: z.array(z.uuid()).max(50) }),
  task_comments: z.object({ task_id: reqUuid("Tarefa inválida."), body: z.string().trim().min(1, "Escreva o comentário.").max(4000) }),
  meetings: z.object({ client_id: reqUuid("Selecione o cliente."), title: req("Título", 200), meeting_type: pick(MEETING_TYPE), status: pick(MEETING_STATUS), starts_at: z.string("Informe data e hora.").refine((v) => !Number.isNaN(Date.parse(v)), "Informe data e hora."), duration_minutes: int(5, 1440), participants: text(1000), agenda: text(), meeting_url: url, recording_url: url, notes: text(20000), decisions: text(20000), next_meeting_at: datetime, owner_id: uuid }),
  meeting_transcripts: z.object({ meeting_id: reqUuid("Reunião inválida."), source: z.enum(["texto", "txt", "docx", "pdf"]), file_name: text(255), content: z.string().trim().min(1, "A transcrição está vazia.").max(2_000_000, "Transcrição grande demais.") }),
  cost_centers: z.object({ name: req("Nome", 80), is_active: z.boolean().nullish().transform((v) => v ?? true) }),
  financial_categories: z.object({ name: req("Nome", 80), kind: pick(TX_KIND), dre_group: pick(DRE_GROUP), is_active: z.boolean().nullish().transform((v) => v ?? true) }),
  financial_transactions: z.object({ kind: pick(TX_KIND), description: req("Descrição", 200), category_id: reqUuid("Selecione a categoria."), cost_center_id: uuid, client_id: uuid, contract_id: uuid, supplier: text(160), amount: reqMoney, competence_on: reqDate("Informe a competência."), due_on: reqDate("Informe o vencimento."), spread_months: int(1, 36).transform((v) => v ?? 1), status: z.enum(["aberto", "pago", "cancelado"], "Selecione o status."), paid_on: date, paid_amount: money, payment_method: optPick(PAYMENT), reconciled_at: datetime, notes: text(2000) }),
  recurring_transactions: z.object({ kind: pick(TX_KIND), description: req("Descrição", 200), category_id: reqUuid("Selecione a categoria."), cost_center_id: uuid, client_id: uuid, supplier: text(160), amount: reqMoney, due_day: int(1, 31).transform((v) => v ?? 10), interval_months: z.preprocess((v) => Number(v), z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(6), z.literal(12)], "Selecione a periodicidade.")), starts_on: reqDate("Informe o início."), ends_on: date, is_active: z.boolean().nullish().transform((v) => v ?? true) }),
  cost_allocations: z.object({ transaction_id: reqUuid("Lançamento inválido."), client_id: reqUuid("Selecione o cliente."), pct: z.preprocess(parseNumber, z.number("Informe o percentual.").gt(0, "Informe um percentual maior que zero.").max(100, "Máximo de 100%.")) }),
  member_costs: z.object({ user_id: reqUuid("Pessoa inválida."), hourly_cost: z.preprocess(parseNumber, z.number("Informe o custo.").min(0).max(99999)) }),
  projects: z.object({ name: req("Nome"), client_id: uuid, description: text(), status: pick(PROJECT_STATUS), owner_id: uuid, starts_on: date, due_on: date, budget_hours: num(0, 99999) }),
  tasks: z.object({ title: req("Tarefa", 200), description: text(), client_id: uuid, project_id: uuid, parent_id: uuid, service_id: uuid, meeting_id: uuid, status: pick(WORK_STATUS), priority: pick(PRIORITY), assignee_id: uuid, due_on: date, estimated_hours: num(0, 9999), recurrence: pick(RECURRENCE), needs_approval: z.boolean().nullish().transform((v) => v ?? false), out_of_scope: z.boolean().nullish().transform((v) => v ?? false), depends_on: z.array(z.uuid()).max(50) }),
  work_comments: z.object({ task_id: reqUuid("Tarefa inválida."), body: z.string().trim().min(1, "Escreva o comentário.").max(4000) }),
  time_entries: z.object({ task_id: uuid, project_id: uuid, client_id: uuid, service_id: uuid, worked_on: reqDate("Informe a data."), minutes: z.preprocess(parseDuration, z.number("Use 1:30 ou 1,5.").int().min(1, "Informe o tempo.").max(1440, "Máximo de 24 horas por lançamento.")), description: text(1000) }),
  pipeline_stages: z.object({ name: req("Nome", 60), position: int(0, 999).transform((v) => v ?? 0), probability: int(0, 100).transform((v) => v ?? 0) }),
  opportunities: z.object({ company: req("Empresa"), stage_id: reqUuid("Selecione o estágio."), decision_maker: text(160), phone: text(40), email, niche: text(80), source: text(100), estimated_revenue: money, media_budget: money, monthly_value: money, one_time_value: money, probability: int(0, 100), owner_id: uuid, next_action: text(300), next_action_on: date, expected_close_on: date, lost_reason: text(500), notes: text() }),
  proposals: z.object({ opportunity_id: reqUuid("Oportunidade inválida."), title: req("Título", 200), status: pick(PROPOSAL_STATUS), intro: text(), terms: text(), valid_until: date, items: z.array(z.object({ name: z.string().trim().min(1, "Dê um nome a cada item.").max(200), qty: z.number().min(0.01).max(9999), price: z.number().min(0).max(99999999), monthly: z.boolean() })).min(1, "Inclua ao menos um item.").max(50) }),
  media_budgets: z.object({ client_id: reqUuid("Selecione o cliente."), month: monthDate, platform: pick(PLATFORMS), planned: reqMoney0 }),
  performance_metrics: z.object({ client_id: reqUuid("Selecione o cliente."), day: reqDate("Informe a data."), platform: pick(PLATFORMS), campaign: z.preprocess((v) => v ?? "", z.string().trim().max(200)), investment: reqMoney0, impressions: int(0, 1e12), reach: int(0, 1e12), clicks: int(0, 1e12), leads: int(0, 1e8), qualified_leads: int(0, 1e8), appointments: int(0, 1e8), attendances: int(0, 1e8), sales: int(0, 1e8), revenue: money, attribution: text(80) }),
  performance_targets: z.object({ client_id: reqUuid("Selecione o cliente."), metric: pick(TARGET_METRIC), target: z.preprocess(parseNumber, z.number("Informe a meta.").gt(0, "A meta precisa ser maior que zero.").max(1e10)) }),
  satisfaction_surveys: z.object({ client_id: reqUuid("Selecione o cliente."), kind: z.enum(["nps", "csat"]), score: z.preprocess(parseNumber, z.number("Informe a nota.").int("Use um número inteiro.").min(0, "De 0 a 10.").max(10, "De 0 a 10.")), respondent: text(160), comment: text(2000), answered_at: datetime.transform((v) => v ?? new Date().toISOString()) }),
  health_assessments: z.object({ client_id: reqUuid("Cliente inválido."), criterion: pick(HEALTH), score: z.preprocess(parseNumber, z.number("Informe a nota.").int("Use um número inteiro.").min(0, "De 0 a 100.").max(100, "De 0 a 100.")), note: text(1000) }),
  retention_plans: z.object({ client_id: reqUuid("Selecione o cliente."), title: req("Título", 200), reason: text(2000), actions: text(), status: pick(RETENTION_STATUS), owner_id: uuid, due_on: date }),
  automations: z.object({ name: req("Nome", 120), trigger_event: z.enum([...EVENTS, ...SCHEDULES].map((e) => e.value) as [string, ...string[]], "Selecione quando executar."), conditions: z.array(z.object({ field: z.string().max(40), op: z.enum(["igual", "diferente", "maior", "menor", "contem"]), value: z.string().max(200) })).max(5), action_type: pick(ACTIONS), action_config: z.record(z.string(), z.unknown()), is_active: z.boolean().nullish().transform((v) => v ?? true) }),
  portal_access: z.object({ user_id: reqUuid("Pessoa inválida."), client_id: reqUuid("Selecione o cliente.") }),
  saved_filters: z.object({ module: z.string().max(40), name: z.string().trim().min(1, "Dê um nome ao filtro.").max(60), payload: z.record(z.string(), z.unknown()) }),
} as const;
export type Resource = keyof typeof schemas;
