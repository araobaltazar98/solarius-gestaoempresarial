"use client";
import { Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { FormSheet } from "@/components/form";
import { useSession } from "@/components/session";
import { Await, Badge, Button, Card, CardHead, Empty, Facts, Page, Status } from "@/components/ui";
import { contractService } from "@/features/fields";
import { ContractForm, DocList, RowMenu, useDelete } from "@/features/shared";
import { save, useList, useOne } from "@/lib/api";
import * as D from "@/lib/domain";
import { brl, date, datetime } from "@/lib/utils";
const pct = (v: any) => (v == null ? null : `${String(v).replace(".", ",")}%`);
export default function ContractPage() { const { id } = useParams<{ id: string }>(); const q = useOne("contracts", id); return <Await q={q} rows={8}>{(c) => <View c={c} />}</Await>; }
function View({ c }: { c: any }) {
  const { can } = useSession(); const router = useRouter(); const del = useDelete(); const [edit, setEdit] = useState(false); const [svc, setSvc] = useState<any>(null);
  const services = useList("contract_services", { contract_id: c.id }); const versions = useList("contract_versions", { contract_id: c.id }); const w = can("contracts.write");
  const draft = ["rascunho", "em_negociacao", "aguardando_assinatura"].includes(c.status);
  return <Page title={c.number} sub={<span className="flex flex-wrap items-center gap-3"><Link href={`/clientes/${c.client_id}`} className="text-gold-ink hover:underline">{c.client_name}</Link><Status options={D.CONTRACT_EFFECTIVE} value={c.effective_status} />{c.effective_status === "proximo_vencimento" && <span>vence em {c.days_to_end} dias{c.auto_renew && ", com renovação automática"}</span>}</span>} actions={<>{draft && can("contracts.delete") && <Button variant="danger" onClick={() => del("contracts", c.id, `Excluir ${c.number}?`, () => router.push("/contratos"))}><Trash2 />Excluir</Button>}{w && <Button variant="primary" onClick={() => setEdit(true)}><Pencil />Editar</Button>}</>}>
    <div className="grid items-start gap-5 lg:grid-cols-3"><div className="space-y-5 lg:col-span-2">
      <Card><CardHead title="Valores e vigência" /><Facts items={[["Valor recorrente", `${brl(c.recurring_amount)} (${D.label(D.INTERVALS, c.billing_interval_months).toLowerCase()})`], ["Equivalente mensal (MRR)", brl(c.monthly_amount)], ["Taxa de implementação", c.setup_fee != null ? brl(c.setup_fee) : null], ["% sobre mídia", pct(c.media_fee_pct)], ["Remuneração variável", c.variable_terms], ["Pagamento", [D.label(D.PAYMENT, c.payment_method), c.due_day && `dia ${c.due_day}`].filter(Boolean).join(", ")], ["Assinatura", c.signed_on && date(c.signed_on)], ["Vigência", c.start_date && `${date(c.start_date)} a ${c.end_date ? date(c.end_date) : "prazo indeterminado"}`], ...(c.terminated_on ? [["Encerrado em", date(c.terminated_on)], ["Motivo", c.termination_reason]] as [string, any][] : [])]} /></Card>
      <Card><CardHead title="Condições" /><Facts items={[["Tipo", D.label(D.CONTRACT_TYPE, c.contract_type)], ["Fidelidade", c.loyalty_months != null ? `${c.loyalty_months} meses` : null], ["Renovação", c.auto_renew ? "Automática" : "Manual"], ["Aviso prévio", c.notice_days != null ? `${c.notice_days} dias` : null], ["Reajuste", [D.label(D.ADJUST, c.adjustment_index), pct(c.adjustment_pct), c.next_adjustment_on && `próximo em ${date(c.next_adjustment_on)}`].filter(Boolean).join(", ")], ["Multa rescisória", c.termination_fee], ["Observações", c.notes]]} /></Card>
      <Card><CardHead title="Serviços incluídos">{w && <Button onClick={() => setSvc({})}><Plus />Adicionar</Button>}</CardHead><Await q={services} rows={2}>{(l) => (l.length ? <ul className="divide-y border-t">{l.map((s) => <li key={s.id} className="flex items-center gap-3 py-3 pr-3 pl-5 text-sm"><div className="min-w-0 flex-1"><p className="font-medium">{s.service_name}</p>{s.scope_notes && <p className="whitespace-pre-line text-muted">{s.scope_notes}</p>}</div><span className="tabular-nums">{s.agreed_price != null ? brl(s.agreed_price) : ""}</span>{w && <RowMenu name={s.service_name} onEdit={() => setSvc(s)} onDelete={() => del("contract_services", s.id, `Remover ${s.service_name} deste contrato?`)} />}</li>)}</ul> : <Empty title="Nenhum serviço vinculado" />)}</Await></Card>
      <DocList link={{ contract_id: c.id }} category="contrato" title="Contrato assinado, aditivos e anexos" /></div>
      <Card><CardHead title="Histórico de versões" hint="Criado automaticamente a cada mudança." /><Await q={versions} rows={3}>{(l) => <ol className="divide-y border-t">{l.map((v) => <li key={v.id} className="px-5 py-3 text-sm"><div className="flex items-center justify-between gap-2"><span className="font-medium">v{v.version_no} · {brl(v.recurring_amount)}</span><Badge tone={v.kind === "status" ? "blue" : "gold"}>{D.label(D.VERSION_KIND, v.kind)}</Badge></div><p className="mt-1 text-muted">Vale desde {date(v.valid_from)} · {D.label(D.CONTRACT_STATUS, v.status)}</p>{v.note && <p className="mt-1">{v.note}</p>}<p className="mt-1 text-xs text-muted">{v.author ?? "Sistema"}, {datetime(v.created_at)}</p></li>)}</ol>}</Await></Card></div>
    <ContractForm open={edit} onClose={() => setEdit(false)} row={c} /><FormSheet key={svc?.id} open={!!svc} onClose={() => setSvc(null)} title={svc?.id ? "Editar serviço do contrato" : "Adicionar serviço"} fields={svc?.id ? contractService.slice(1) : contractService} schema={D.schemas.contract_services} initial={svc} fixed={{ contract_id: c.id }} onSave={(v) => save("contract_services", svc?.id, v)} />
  </Page>;
}
