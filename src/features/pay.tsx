"use client";
import { useState } from "react";
import { Button, Modal } from "@/components/ui";
import { save, useAct } from "@/lib/api";
import { PAYMENT } from "@/lib/domain";
import { brl, date, today } from "@/lib/utils";
/** Registra o recebimento (ou pagamento) na própria cobrança, sem criar outro lançamento. */
export function PayButton({ t }: { t: any }) {
  const [v, setV] = useState<any>(null); const inc = t.kind === "receita"; const act = useAct(() => save("financial_transactions", t.id, { status: "pago", paid_on: v.on, paid_amount: v.amount, payment_method: v.how || null }), inc ? "Entrada registrada." : "Pagamento registrado."); if (t.status !== "aberto") return null;
  return <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}><Button size="sm" aria-label={`${inc ? "Registrar entrada" : "Registrar pagamento"}: ${t.description}`} onClick={() => setV({ on: today(), amount: brl(t.amount).replace(/^R\$\s?/, ""), how: t.payment_method ?? "" })}>{inc ? "Registrar entrada" : "Registrar pagamento"}</Button>
    <Modal open={!!v} onClose={() => setV(null)} title={inc ? "Registrar entrada" : "Registrar pagamento"} description={`${t.description}${t.client_name ? `, ${t.client_name}` : ""}. Vence em ${date(t.due_on)}.`} footer={<Button variant="primary" disabled={!v?.on || !v?.amount} loading={act.isPending} onClick={() => act.mutate(undefined, { onSuccess: () => setV(null) })}>{inc ? "Confirmar entrada" : "Confirmar pagamento"}</Button>}>{v && <div className="grid gap-4 text-sm font-medium sm:grid-cols-3"><label>{inc ? "Recebido em" : "Pago em"}<input type="date" max={today()} className="field mt-1.5" value={v.on} onChange={(e) => setV({ ...v, on: e.target.value })} /></label><label>Valor<input inputMode="decimal" className="field mt-1.5" value={v.amount} onChange={(e) => setV({ ...v, amount: e.target.value })} /></label><label>Forma<select className="field mt-1.5" value={v.how} onChange={(e) => setV({ ...v, how: e.target.value })}><option value="">Não informar</option>{PAYMENT.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</select></label></div>}</Modal></span>;
}
