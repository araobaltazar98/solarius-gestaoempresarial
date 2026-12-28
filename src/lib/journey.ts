import { z } from "zod";
import type { Tone } from "./domain";
import { validTaxId } from "./domain";
/** Regras da jornada compartilhadas entre a tela do cliente, o painel e o servidor. */
export type Phase = "diagnostico" | "proposta_fazer" | "proposta_enviada" | "aprovada" | "perdida" | "dados" | "contrato" | "assinar" | "reuniao" | "preparo" | "resultados";
export const PHASES: Record<Phase, { label: string; tone: Tone; mine: boolean; todo: string }> = {
  diagnostico: { label: "Aguardando diagnóstico", tone: "gray", mine: false, todo: "O cliente está respondendo às perguntas" },
  proposta_fazer: { label: "Fazer proposta", tone: "gold", mine: true, todo: "Montar a proposta" },
  proposta_enviada: { label: "Proposta enviada", tone: "blue", mine: false, todo: "Aguardando a resposta do cliente" },
  aprovada: { label: "Proposta aprovada", tone: "green", mine: true, todo: "Converter em cliente" },
  perdida: { label: "Não fechou", tone: "red", mine: false, todo: "" },
  dados: { label: "Aguardando dados", tone: "gray", mine: false, todo: "O cliente está preenchendo os dados do contrato" },
  contrato: { label: "Gerar contrato", tone: "gold", mine: true, todo: "Gerar e enviar o contrato" },
  assinar: { label: "Aguardando assinatura", tone: "blue", mine: false, todo: "O cliente precisa assinar o contrato" },
  reuniao: { label: "Agendar reunião", tone: "blue", mine: false, todo: "O cliente está escolhendo o horário da reunião" },
  preparo: { label: "Onboarding", tone: "gold", mine: true, todo: "Fazer a reunião e colocar as campanhas no ar" },
  resultados: { label: "Em acompanhamento", tone: "green", mine: false, todo: "" },
};
export function phaseOf(j: { client_id?: string | null; stage_kind?: string | null; briefing_at?: unknown; proposal_status?: string | null; proposal_answer?: string | null; data_at?: unknown; contract_status: string; meeting_id?: string | null; meeting_status?: string | null; live_at?: unknown }): Phase {
  if (j.client_id) return j.live_at ? "resultados" : !j.data_at ? "dados" : j.contract_status === "assinado" ? (j.meeting_id && j.meeting_status !== "cancelada" ? "preparo" : "reuniao") : j.contract_status === "enviado" ? "assinar" : "contrato";
  if (j.stage_kind === "perdido") return "perdida";
  if (j.proposal_answer === "aprovada") return "aprovada";
  if (j.proposal_status === "enviada") return "proposta_enviada";
  return j.briefing_at ? "proposta_fazer" : "diagnostico";
}
/** Dúvida do cliente também é vez do gestor. */
export const isMine = (j: any) => PHASES[phaseOf(j)].mine || (phaseOf(j) === "proposta_enviada" && j.proposal_answer === "duvida") || j.contract_status === "recusado";

export const WHERE: [string, string][] = [["instagram", "Instagram"], ["facebook", "Facebook"], ["google", "Google"], ["youtube", "YouTube"], ["linkedin", "LinkedIn"], ["tiktok", "TikTok"], ["outros", "Outros"]];
export const WHO: [string, string][] = [["proprio", "Eu mesmo cuido"], ["equipe", "Alguém da minha equipe"], ["agencia", "Uma agência ou gestor"]];
export const LOST = ["Achou caro", "Sem orçamento agora", "Escolheu outra empresa", "Vai fazer por conta própria", "Não viu valor no serviço", "Não é o momento", "Parou de responder", "Outro"];
const t = (n: number) => z.string().trim().max(n).default("");
const num = (max: number, msg: string) => z.number(msg).min(0, msg).max(max, msg).nullable().default(null);
export const briefingSchema = z.object({
  investe: z.boolean("Diga se você já anuncia."), quanto: num(1e8, "Confira o valor investido."), onde: z.array(z.enum(WHERE.map((w) => w[0]) as [string, ...string[]])).max(7).default([]), onde_outro: t(120),
  quem: z.enum(["", ...WHO.map((w) => w[0])] as [string, ...string[]]).default(""), instagram: t(120), site: t(200), outras_redes: t(300),
  ticket: num(1e8, "Confira o valor médio."), vendas: num(1e6, "Confira o número de vendas."), crm: z.enum(["sim", "nao", "nao_sei"], "Diga se você usa um CRM."), crm_qual: t(120),
}).superRefine((v, c) => { if (v.investe && !v.onde.length) c.addIssue({ code: "custom", path: ["onde"], message: "Marque onde você anuncia." }); if (v.onde.includes("outros") && !v.onde_outro) c.addIssue({ code: "custom", path: ["onde_outro"], message: "Escreva qual é a outra plataforma." }); });
export type Briefing = z.infer<typeof briefingSchema>;
export const digits = (v: string) => v.replace(/[^0-9a-z]/gi, "").toUpperCase();
const need = (m: string, n = 200) => z.string().trim().min(2, m).max(n);
/** Opcional no que já está salvo: quem preencheu antes destas perguntas continua válido. */
export const PAY_WAYS: [string, string][] = [["pix", "Pix"], ["boleto", "Boleto"], ["cartao", "Cartão"]]; export const DUE_DAYS = [10, 20] as const;
export const savedDataSchema = z.object({
  pagamento: z.enum(["pix", "boleto", "cartao"], "Escolha como prefere pagar.").optional(), vencimento: z.union([z.literal(10), z.literal(20)], "Escolha o melhor dia.").optional(),
  tipo: z.enum(["pj", "pf"]), nome: need("Escreva o nome completo de quem vai assinar."), razao_social: t(200), documento: z.string().transform(digits),
  cep: z.string().transform((v) => v.replace(/\D/g, "")).refine((v) => v.length === 8, "O CEP tem 8 números."), rua: need("Escreva a rua."), numero: z.string().trim().min(1, "Escreva o número. Se não tiver, use S/N.").max(20), complemento: t(120), bairro: need("Escreva o bairro.", 120), cidade: need("Escreva a cidade.", 120), uf: z.string().trim().length(2, "Use a sigla do estado, como SP.").transform((v) => v.toUpperCase()),
  telefone: z.string().transform((v) => v.replace(/\D/g, "")).refine((v) => v.length >= 10 && v.length <= 13, "Confira o telefone, com DDD."), email: z.email("Confira o e-mail."),
}).superRefine((v, c) => {
  if (v.tipo === "pj" && v.razao_social.length < 2) c.addIssue({ code: "custom", path: ["razao_social"], message: "Escreva a razão social." });
  if (v.documento.length !== (v.tipo === "pj" ? 14 : 11) || !validTaxId(v.documento)) c.addIssue({ code: "custom", path: ["documento"], message: v.tipo === "pj" ? "Confira o CNPJ." : "Confira o CPF." });
});
export const dataSchema = savedDataSchema.superRefine((v, c) => { if (!v.pagamento) c.addIssue({ code: "custom", path: ["pagamento"], message: "Escolha como prefere pagar." }); if (!v.vencimento) c.addIssue({ code: "custom", path: ["vencimento"], message: "Escolha o melhor dia." }); });
export type ContractData = z.infer<typeof savedDataSchema>;
export const fullAddress = (d: ContractData) => `${d.rua}, ${d.numero}${d.complemento ? `, ${d.complemento}` : ""}, ${d.bairro}, ${d.cidade}/${d.uf}, CEP ${d.cep.replace(/(\d{5})(\d{3})/, "$1-$2")}`;

// ───── Horários da reunião ─────
/** source "google": o gestor cria eventos "Disponível" na Google Agenda. "fixo": dias e horas fixos, menos o que estiver ocupado. */
export type Scheduling = { source: "google" | "fixo"; days: number[]; start: string; end: string; break_start: string; break_end: string; duration: number; notice_hours: number; horizon_days: number };
export const SCHEDULING: Scheduling = { source: "google", days: [1, 2, 3, 4, 5], start: "09:00", end: "18:00", break_start: "12:00", break_end: "13:30", duration: 60, notice_hours: 24, horizon_days: 14 };
/** Feriados nacionais de data fixa. Os móveis, bloqueie na agenda. */
const HOLIDAYS = ["01-01", "04-21", "05-01", "09-07", "10-12", "11-02", "11-15", "11-20", "12-25"];
const HOUR = 3_600_000, DAY = 24 * HOUR; const min = (h: string) => { const [a, b] = h.split(":").map(Number); return a * 60 + b; };
/** Horários livres em São Paulo (UTC-3 fixo desde 2019). */
export function freeSlots(now: number, cfg: Scheduling, busy: { start: number; end: number }[]) {
  const out: { day: string; times: string[] }[] = []; const base = Math.floor((now - 3 * HOUR) / DAY) * DAY;
  for (let d = 0; d <= cfg.horizon_days; d++) {
    const day = base + d * DAY; if (!cfg.days.includes(new Date(day).getUTCDay()) || HOLIDAYS.includes(new Date(day).toISOString().slice(5, 10))) continue; const times: string[] = [];
    for (let m = min(cfg.start); m + cfg.duration <= min(cfg.end); m += cfg.duration) {
      if (cfg.break_start < cfg.break_end && m < min(cfg.break_end) && m + cfg.duration > min(cfg.break_start)) continue;
      const s = day + 3 * HOUR + m * 60_000, e = s + cfg.duration * 60_000;
      if (s < now + cfg.notice_hours * HOUR || busy.some((b) => b.start < e && b.end > s)) continue; times.push(new Date(s).toISOString());
    }
    if (times.length) out.push({ day: new Date(day).toISOString().slice(0, 10), times });
  }
  return out;
}
type Span = { start: number; end: number };
export const isWindow = (title: string) => /^\s*(dispon[ií]ve(l|is)|livre)(?![\p{L}])/iu.test(title);
/** Horários dentro dos blocos "Disponível". Um bloco de dia inteiro respeita o expediente das Configurações. */
export function windowSlots(now: number, cfg: Scheduling, windows: (Span & { allDay?: boolean })[], busy: Span[]) {
  const spans = windows.flatMap((w) => { if (!w.allDay) return [w]; const out: Span[] = []; for (let d = w.start; d < w.end; d += DAY) { const at = (h: string) => d + min(h) * 60_000; if (cfg.break_start < cfg.break_end) out.push({ start: at(cfg.start), end: at(cfg.break_start) }, { start: at(cfg.break_end), end: at(cfg.end) }); else out.push({ start: at(cfg.start), end: at(cfg.end) }); } return out; });
  const len = cfg.duration * 60_000, from = now + cfg.notice_hours * HOUR, to = (Math.floor((now - 3 * HOUR) / DAY) + cfg.horizon_days + 1) * DAY + 3 * HOUR; const all = new Set<number>();
  for (const w of spans) for (let s = w.start; s + len <= w.end; ) { const hit = busy.filter((b) => b.start < s + len && b.end > s); if (hit.length) { s = Math.max(s + 60_000, Math.ceil(Math.max(...hit.map((b) => b.end)) / 900_000) * 900_000); continue; } if (s >= from && s < to) all.add(s); s += len; }
  const days = new Map<string, string[]>(); let last = 0; for (const s of [...all].sort((a, b) => a - b)) { if (s < last) continue; last = s + len; const day = new Date(s - 3 * HOUR).toISOString().slice(0, 10); days.set(day, [...(days.get(day) ?? []), new Date(s).toISOString()]); }
  return [...days].map(([day, times]) => ({ day, times }));
}
