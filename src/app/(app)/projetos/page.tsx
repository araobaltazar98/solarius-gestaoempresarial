"use client";
import { Plus } from "lucide-react";
import { useState } from "react";
import { FormSheet } from "@/components/form";
import { useSession } from "@/components/session";
import { DataTable, type Col } from "@/components/table";
import { Await, Bar, Button, Empty, Facts, Modal, Page, Status } from "@/components/ui";
import * as F from "@/features/fields";
import { RowMenu, useDelete } from "@/features/shared";
import { TaskForm, TaskSheet } from "@/features/tasks";
import { save, useList } from "@/lib/api";
import * as D from "@/lib/domain";
import { cn, date, hours, today } from "@/lib/utils";
export default function Projects() {
  const { can } = useSession(); const w = can("tasks.write"); const q = useList("projects"); const [row, setRow] = useState<any>(null); const [sel, setSel] = useState<string | null>(null); const del = useDelete(); const cur = q.data?.find((p) => p.id === sel);
  const over = (p: any) => p.budget_hours && p.minutes / 60 > p.budget_hours;
  const cols: Col[] = [{ id: "n", head: "Projeto", value: (r) => r.name }, { id: "c", head: "Cliente", value: (r) => r.client_name }, { id: "s", head: "Status", value: (r) => D.label(D.PROJECT_STATUS, r.status), cell: (r) => <Status options={D.PROJECT_STATUS} value={r.status} /> }, { id: "p", head: "Progresso", value: (r) => (r.tasks ? Math.round((100 * r.done) / r.tasks) : null), cell: (r) => (r.tasks ? <span className="flex items-center gap-2"><span className="w-20"><Bar value={(100 * r.done) / r.tasks} /></span>{r.done}/{r.tasks}</span> : <span className="text-muted">Sem tarefas</span>) }, { id: "h", head: "Horas", right: true, value: (r) => r.minutes, cell: (r) => <span className={cn(over(r) && "text-bad")}>{hours(r.minutes)}{r.budget_hours ? ` / ${r.budget_hours}h` : ""}</span> }, { id: "d", head: "Entrega", value: (r) => r.due_on, cell: (r) => <span className={cn(r.status === "ativo" && r.due_on && r.due_on < today() && "text-bad")}>{date(r.due_on)}</span> }, { id: "r", head: "Responsável", value: (r) => r.owner_name }];
  const add = w && <Button variant="primary" onClick={() => setRow({})}><Plus />Novo projeto</Button>;
  return <Page title="Projetos" actions={add}><DataTable module="projetos" query={q} cols={cols} onRow={(r) => setSel(r.id)} filters={[{ id: "s", label: "Status", options: D.PROJECT_STATUS, match: (r: any, v) => r.status === v }]} actions={w ? (r: any) => <RowMenu name={r.name} onEdit={() => setRow(r)} onDelete={() => del("projects", r.id, `Excluir ${r.name}?`, undefined, "As tarefas e horas continuam, sem o vínculo com o projeto.")} /> : undefined} empty={<Empty title="Nenhum projeto" action={add}>Agrupe tarefas e acompanhe horas previstas e realizadas.</Empty>} />
    <FormSheet key={row?.id} open={!!row} onClose={() => setRow(null)} title={row?.id ? "Editar projeto" : "Novo projeto"} fields={F.project} schema={D.schemas.projects} initial={{ status: "ativo", ...row }} onSave={(v) => save("projects", row?.id, v)} />{cur && <Detail p={cur} onClose={() => setSel(null)} w={w} />}</Page>;
}
function Detail({ p, onClose, w }: any) {
  const q = useList("tasks", { project_id: p.id }); const [form, setForm] = useState<any>(null); const [t, setT] = useState<string | null>(null);
  return <><Modal side wide open onClose={onClose} title={p.name} footer={w && <Button variant="primary" onClick={() => setForm({})}><Plus />Nova tarefa</Button>}><div className="-mx-5 -mt-5"><Facts items={[["", ""]].slice(1).concat([["Cliente", p.client_name], ["Responsável", p.owner_name], ["Período", `${date(p.starts_on)} a ${date(p.due_on)}`], ["Horas", `${hours(p.minutes)}${p.budget_hours ? ` de ${p.budget_hours}h` : ""}`], ["Descrição", p.description]]) as any} /></div><Await q={q} rows={3}>{(l) => (l.length ? <ul className="divide-y border-y text-sm">{l.filter((x) => !x.parent_id).map((x) => <li key={x.id}><button className="flex w-full items-center gap-3 py-2.5 text-left hover:text-gold-ink" onClick={() => setT(x.id)}><span className="flex-1 truncate">{x.title}</span><Status options={D.WORK_STATUS} value={x.status} /><span className="w-20 text-right text-xs text-muted">{date(x.due_on)}</span></button></li>)}</ul> : <Empty title="Nenhuma tarefa neste projeto" />)}</Await></Modal><TaskForm row={form} onClose={() => setForm(null)} fixed={{ project_id: p.id, client_id: p.client_id }} /><TaskSheet id={t} onClose={() => setT(null)} /></>;
}
