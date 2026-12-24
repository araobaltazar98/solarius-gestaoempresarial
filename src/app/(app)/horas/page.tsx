"use client";
import { Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { ChartCard } from "@/components/charts";
import { FormSheet } from "@/components/form";
import { useSession } from "@/components/session";
import { DataTable, type Col } from "@/components/table";
import { Button, Card, Empty, Page } from "@/components/ui";
import { timeEntry } from "@/features/fields";
import { PAST, usePeriod } from "@/features/period";
import { RowMenu, useDelete } from "@/features/shared";
import { useProjects } from "@/features/tasks";
import { save, useList, useTeam } from "@/lib/api";
import { schemas } from "@/lib/domain";
import { date, hours, today } from "@/lib/utils";
export default function Hours() {
  const { can, user } = useSession(); const w = can("tasks.write"); const p = usePeriod(PAST, "mes"); const q = useList("time_entries", { from: p.from, to: p.to }, p.valid); const team = useTeam(); const projects = useProjects(); const [row, setRow] = useState<any>(null); const del = useDelete();
  const by = useMemo(() => (k: string, none: string) => [...Map.groupBy(q.data ?? [], (e: any) => e[k] ?? none)].map(([name, l]) => ({ name, value: Math.round(l.reduce((t, e: any) => t + e.minutes, 0) / 6) / 10 })).sort((a, b) => b.value - a.value), [q.data]);
  const cols: Col[] = [{ id: "d", head: "Data", value: (r) => r.worked_on, cell: (r) => date(r.worked_on), csv: (r) => date(r.worked_on) }, { id: "u", head: "Pessoa", value: (r) => r.user_name }, { id: "c", head: "Cliente", value: (r) => r.client_name ?? "Interno" }, { id: "t", head: "Atividade", value: (r) => [r.task_title, r.description].filter(Boolean).join(": ") }, { id: "p", head: "Projeto", value: (r) => r.project_name, hidden: true }, { id: "s", head: "Serviço", value: (r) => r.service_name }, { id: "h", head: "Tempo", right: true, value: (r) => r.minutes, cell: (r) => hours(r.minutes), csv: (r) => (r.minutes / 60).toFixed(2).replace(".", ",") }];
  const add = w && <Button variant="primary" onClick={() => setRow({ worked_on: today() })}><Plus />Registrar horas</Button>; const sum = (q.data ?? []).reduce((t, e) => t + e.minutes, 0);
  return <Page title="Horas" sub={q.data ? `${hours(sum)} no período` : undefined} actions={<>{p.el}{add}</>}>{!!q.data?.length && <div className="mb-5 grid gap-5 lg:grid-cols-2"><ChartCard title="Horas por cliente" data={by("client_name", "Interno")} x="name" series={[{ key: "value", label: "Horas", color: "var(--series-1)" }]} format="months_h" kind="rows" /><ChartCard title="Horas por pessoa" data={by("user_name", "—")} x="name" series={[{ key: "value", label: "Horas", color: "var(--series-1)" }]} format="months_h" kind="rows" /></div>}
    <DataTable module="horas" query={q} cols={cols} filters={[{ id: "u", label: "Pessoa", options: (team.data?.members ?? []).map((m: any) => ({ value: m.user_id, label: m.name })), match: (r: any, v) => r.user_id === v }]} actions={(r: any) => (r.user_id === user.id && w ? <RowMenu name="lançamento" onEdit={() => setRow(r)} onDelete={() => del("time_entries", r.id, "Excluir este lançamento?")} /> : null)} empty={<Empty title="Nenhuma hora no período" action={add}>As horas alimentam a rentabilidade por cliente.</Empty>} />
    <FormSheet key={row?.id} open={!!row} onClose={() => setRow(null)} title={row?.id ? "Editar horas" : "Registrar horas"} fields={timeEntry(projects)} schema={schemas.time_entries} initial={row} onSave={(v) => save("time_entries", row?.id, v)} /></Page>;
}
