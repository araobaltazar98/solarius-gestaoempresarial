"use client";
import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useSession } from "@/components/session";
import { DataTable, type Col } from "@/components/table";
import { Button, Empty, Page, Status } from "@/components/ui";
import { ContractForm } from "@/features/shared";
import { useList } from "@/lib/api";
import * as D from "@/lib/domain";
import { brl, date } from "@/lib/utils";
export default function Contracts() {
  const { can, org } = useSession(); const router = useRouter(); const [form, setForm] = useState(false); const q = useList("contracts");
  const cols: Col[] = [
    { id: "numero", head: "Contrato", value: (r) => r.number }, { id: "cliente", head: "Cliente", value: (r) => r.client_name }, { id: "status", head: "Status", value: (r) => D.label(D.CONTRACT_EFFECTIVE, r.effective_status), cell: (r) => <Status options={D.CONTRACT_EFFECTIVE} value={r.effective_status} /> },
    { id: "mensal", head: "Valor mensal", right: true, value: (r) => r.monthly_amount, cell: (r) => brl(r.monthly_amount) }, { id: "inicio", head: "Início", value: (r) => r.start_date, cell: (r) => date(r.start_date), csv: (r) => date(r.start_date) },
    { id: "fim", head: "Término", value: (r) => r.end_date, cell: (r) => (r.end_date ? <>{date(r.end_date)}{r.days_to_end != null && r.days_to_end <= Math.max(...org.settings.contract_alert_days) && r.effective_status !== "ativo" && <span className="text-muted"> ({r.days_to_end < 0 ? `há ${-r.days_to_end} d` : `${r.days_to_end} d`})</span>}</> : "Indeterminado"), csv: (r) => date(r.end_date) },
    { id: "renova", head: "Renovação", value: (r) => (r.auto_renew ? "Automática" : "Manual") }, { id: "servicos", head: "Serviços", value: (r) => r.service_names.join(", ") }, { id: "tipo", head: "Tipo", value: (r) => D.label(D.CONTRACT_TYPE, r.contract_type), hidden: true }, { id: "venc", head: "Dia do pagamento", value: (r) => r.due_day, hidden: true },
  ];
  const add = can("contracts.write") && <Button variant="primary" onClick={() => setForm(true)}><Plus />Novo contrato</Button>;
  return <Page title="Contratos" actions={add}><DataTable module="contratos" query={q} cols={cols} onRow={(r) => router.push(`/contratos/${r.id}`)} searchPlaceholder="Buscar contrato ou cliente" filters={[{ id: "status", label: "Status", options: D.CONTRACT_EFFECTIVE, match: (r: any, v) => r.effective_status === v }, { id: "vence", label: "Vencimento", options: [...org.settings.contract_alert_days].sort((a, b) => a - b).map((d) => ({ value: String(d), label: `Em até ${d} dias` })), match: (r: any, v) => r.days_to_end != null && r.days_to_end >= 0 && r.days_to_end <= Number(v) }]} empty={<Empty title="Nenhum contrato" action={add}>MRR, previsão de receita e alertas de vencimento nascem dos contratos.</Empty>} /><ContractForm open={form} onClose={() => setForm(false)} /></Page>;
}
