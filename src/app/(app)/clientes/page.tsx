"use client";
import { Archive, ArchiveRestore, Plus, Trash2, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useSession } from "@/components/session";
import { DataTable, type Col } from "@/components/table";
import { Button, Empty, Page, Status } from "@/components/ui";
import { Trash, useRemoveClients } from "@/features/remove";
import { ImportClients } from "@/features/import-clients";
import { ClientForm, Logo } from "@/features/shared";
import { save, useAct, useList, useTeam } from "@/lib/api";
import { CLIENT_STATUS } from "@/lib/domain";
import { brl, date, taxId, tenure } from "@/lib/utils";

export default function Clients() {
  const { can } = useSession(); const router = useRouter(); const [archived, setArchived] = useState(false); const [form, setForm] = useState(false); const [imp, setImp] = useState(false); const remove = useRemoveClients(); const back = useAct((id: string) => save("clients", id, { deleted_at: null }), "Cliente restaurado."); const x = can("clients.delete"); const pick = (r: any) => ({ id: r.id, name: r.trade_name, archived });
  const q = useList("clients", { archived: archived ? "1" : "" }); const team = useTeam();
  const niches = useMemo(() => [...new Set((q.data ?? []).map((c) => c.niche).filter(Boolean))].sort().map((n: any) => ({ value: n, label: n })), [q.data]);
  const cols: Col[] = [
    { id: "nome", head: "Cliente", value: (r) => r.trade_name, cell: (r) => <span className="flex items-center gap-3"><Logo c={r} size="size-7" /><span className="truncate">{r.trade_name}</span></span> },
    { id: "status", head: "Status", value: (r) => CLIENT_STATUS.find((s) => s.value === r.status)?.label, cell: (r) => <Status options={CLIENT_STATUS} value={r.status} /> },
    { id: "nicho", head: "Nicho", value: (r) => r.niche }, { id: "resp", head: "Responsável", value: (r) => r.owner_name },
    ...(can("contracts.read") ? [{ id: "fee", head: "Mensalidade", right: true, value: (r: any) => r.monthly_fee, cell: (r: any) => brl(r.monthly_fee) }] : []),
    { id: "midia", head: "Verba de mídia", right: true, value: (r) => r.media_budget_monthly, cell: (r) => brl(r.media_budget_monthly) },
    { id: "inicio", head: "Relacionamento", value: (r) => r.relationship_start, cell: (r) => tenure(r.relationship_start, r.ended_on), csv: (r) => date(r.relationship_start) },
    { id: "cidade", head: "Cidade", value: (r) => r.city, hidden: true }, { id: "doc", head: "CNPJ/CPF", value: (r) => r.tax_id, cell: (r) => taxId(r.tax_id), hidden: true }, { id: "origem", head: "Origem", value: (r) => r.source, hidden: true },
  ];
  const add = can("clients.write") && <Button variant="primary" onClick={() => setForm(true)}><Plus />Adicionar cliente atual</Button>;
  return <Page title={archived ? "Clientes arquivados" : "Clientes"} actions={<><Button variant="ghost" onClick={() => setArchived(!archived)}><Archive />{archived ? "Ver ativos" : "Arquivados"}</Button>{can("clients.write") && <Button onClick={() => setImp(true)}><Upload />Importar CSV</Button>}{add}</>}>
    <DataTable module="clientes" key={String(archived)} query={q} cols={cols} onRow={(r) => router.push(`/clientes/${r.id}`)} searchPlaceholder="Buscar cliente"
      bulk={x ? (l: any[], clear) => <Button size="sm" variant="danger" onClick={() => remove(l.map(pick), clear)}><Trash2 />Excluir {l.length}</Button> : undefined} actions={x ? (r: any) => <span className="flex justify-end">{archived && <Button variant="ghost" size="icon" aria-label={`Restaurar ${r.trade_name}`} title="Restaurar" onClick={() => back.mutate(r.id)}><ArchiveRestore /></Button>}<Trash name={r.trade_name} onClick={() => remove([pick(r)])} /></span> : undefined}
      filters={[{ id: "status", label: "Status", options: CLIENT_STATUS, match: (r: any, v) => r.status === v }, { id: "nicho", label: "Nicho", options: niches, match: (r: any, v) => r.niche === v }, { id: "resp", label: "Responsável", options: (team.data?.members ?? []).map((m: any) => ({ value: m.user_id, label: m.name })), match: (r: any, v) => r.owner_id === v }]}
      empty={archived ? <Empty title="Nenhum cliente arquivado" /> : <Empty title="Cadastre o primeiro cliente" action={add}>A partir dele você cria contratos, inicia o onboarding e registra reuniões.</Empty>} />
    <ClientForm open={form} onClose={() => setForm(false)} /><ImportClients open={imp} onClose={() => setImp(false)} />
  </Page>;
}
