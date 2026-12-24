"use client";
import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useSession } from "@/components/session";
import { DataTable, type Col } from "@/components/table";
import { Button, Empty, Page, Status } from "@/components/ui";
import { MeetingForm } from "@/features/shared";
import { useList } from "@/lib/api";
import * as D from "@/lib/domain";
import { datetime } from "@/lib/utils";
export default function Meetings() {
  const { can } = useSession(); const router = useRouter(); const [form, setForm] = useState(false); const q = useList("meetings"); const add = can("meetings.write") && <Button variant="primary" onClick={() => setForm(true)}><Plus />Nova reunião</Button>;
  const cols: Col[] = [{ id: "titulo", head: "Reunião", value: (r) => r.title }, { id: "cliente", head: "Cliente", value: (r) => r.client_name }, { id: "quando", head: "Data", value: (r) => r.starts_at, cell: (r) => datetime(r.starts_at), csv: (r) => datetime(r.starts_at) }, { id: "tipo", head: "Tipo", value: (r) => D.label(D.MEETING_TYPE, r.meeting_type) }, { id: "status", head: "Status", value: (r) => D.label(D.MEETING_STATUS, r.status), cell: (r) => <Status options={D.MEETING_STATUS} value={r.status} /> }, { id: "resp", head: "Responsável", value: (r) => r.owner_name }, { id: "transc", head: "Transcrição", value: (r) => (r.transcripts > 0 ? "Sim" : "Não") }];
  const when = [{ value: "prox", label: "Próximas" }, { value: "pass", label: "Passadas" }];
  return <Page title="Reuniões" actions={add}><DataTable module="reunioes" query={q} cols={cols} onRow={(r) => router.push(`/reunioes/${r.id}`)} searchPlaceholder="Buscar reunião" filters={[{ id: "quando", label: "Período", options: when, match: (r: any, v) => (v === "prox") === (Date.parse(r.starts_at) >= Date.now()) }, { id: "status", label: "Status", options: D.MEETING_STATUS, match: (r: any, v) => r.status === v }, { id: "tipo", label: "Tipo", options: D.MEETING_TYPE, match: (r: any, v) => r.meeting_type === v }]} empty={<Empty title="Nenhuma reunião registrada" action={add}>Guarde pauta, decisões, gravação e transcrição no mesmo lugar.</Empty>} /><MeetingForm open={form} onClose={() => setForm(false)} /></Page>;
}
