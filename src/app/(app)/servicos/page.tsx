"use client";
import { Plus } from "lucide-react";
import { useState } from "react";
import { FormSheet } from "@/components/form";
import { useSession } from "@/components/session";
import { DataTable, type Col } from "@/components/table";
import { Button, Empty, Facts, Modal, Page, Status } from "@/components/ui";
import { service } from "@/features/fields";
import { RowMenu, useDelete } from "@/features/shared";
import { rpc, save, useAct, useList } from "@/lib/api";
import * as D from "@/lib/domain";
import { brl } from "@/lib/utils";
export default function Services() {
  const { can } = useSession(); const q = useList("services"); const del = useDelete(); const [row, setRow] = useState<any>(null); const [view, setView] = useState<any>(null); const w = can("services.write");
  const suggest = useAct(() => rpc("suggest_services"), "Catálogo sugerido adicionado. Ajuste preços e escopo.");
  const cols: Col[] = [{ id: "nome", head: "Serviço", value: (r) => r.name }, { id: "cat", head: "Categoria", value: (r) => r.category }, { id: "preco", head: "Preço de referência", right: true, value: (r) => r.reference_price, cell: (r) => brl(r.reference_price) }, { id: "custo", head: "Custo estimado", right: true, value: (r) => r.estimated_cost, cell: (r) => brl(r.estimated_cost) }, { id: "horas", head: "Horas", right: true, value: (r) => r.estimated_hours }, { id: "per", head: "Periodicidade", value: (r) => D.label(D.PERIODICITY, r.periodicity) }, { id: "exec", head: "Execução", value: (r) => D.label(D.DELIVERY, r.delivery_mode), cell: (r) => <Status options={D.DELIVERY} value={r.delivery_mode} /> }, { id: "status", head: "Status", value: (r) => D.label(D.ACTIVE, r.status), cell: (r) => <Status options={D.ACTIVE} value={r.status} /> }, { id: "resp", head: "Responsável", value: (r) => r.owner_name, hidden: true }];
  const add = w && <Button variant="primary" onClick={() => setRow({})}><Plus />Novo serviço</Button>;
  return <Page title="Serviços" sub="Catálogo com preço, custo, entregáveis e limites de escopo." actions={add}><DataTable module="servicos" query={q} cols={cols} onRow={setView} searchPlaceholder="Buscar serviço" filters={[{ id: "exec", label: "Execução", options: D.DELIVERY, match: (r: any, v) => r.delivery_mode === v }, { id: "status", label: "Status", options: D.ACTIVE, match: (r: any, v) => r.status === v }]} actions={w ? (r: any) => <RowMenu name={r.name} onEdit={() => setRow(r)} onDelete={() => del("services", r.id, `Excluir ${r.name}?`)} /> : undefined}
    empty={<Empty title="Monte seu catálogo" action={w && <><Button loading={suggest.isPending} onClick={() => suggest.mutate(undefined)}>Usar catálogo sugerido</Button>{add}</>}>O catálogo sugerido traz 11 serviços de assessoria, sem preço, para você completar.</Empty>} />
    <Modal side open={!!view} onClose={() => setView(null)} title={view?.name} footer={w && <Button variant="primary" onClick={() => { setRow(view); setView(null); }}>Editar</Button>}>{view && <div className="-mx-5"><Facts items={service.slice(1).map((f) => [f.label, f.name === "owner_id" ? view.owner_name : f.type === "money" ? (view[f.name] != null ? brl(view[f.name]) : null) : f.options ? D.label(f.options, view[f.name]) : view[f.name]])} /></div>}</Modal>
    <FormSheet key={row?.id} open={!!row} onClose={() => setRow(null)} title={row?.id ? "Editar serviço" : "Novo serviço"} fields={service} schema={D.schemas.services} initial={row?.id ? row : { status: "ativo", periodicity: "mensal", delivery_mode: "interno" }} onSave={(v) => save("services", row?.id, v)} /></Page>;
}
