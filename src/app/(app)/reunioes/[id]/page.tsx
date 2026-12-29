"use client";
import { Check, ExternalLink, Pencil, Trash2, Video } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { useSession } from "@/components/session";
import { Await, Button, Card, CardHead, Facts, Page, Status } from "@/components/ui";
import { DocList, MeetingForm, TranscriptBox, useDelete } from "@/features/shared";
import { MeetingAi } from "@/features/meeting-ai";
import { save, useAct, useOne } from "@/lib/api";
import * as D from "@/lib/domain";
import { datetime } from "@/lib/utils";
export default function MeetingPage() { const { id } = useParams<{ id: string }>(); const q = useOne("meetings", id); return <Await q={q} rows={8}>{(m) => <View m={m} />}</Await>; }
function View({ m }: { m: any }) {
  const { can } = useSession(); const router = useRouter(); const del = useDelete(); const [edit, setEdit] = useState(false); const w = can("meetings.write"); const done = useAct(() => save("meetings", m.id, { status: "realizada" }), "Reunião marcada como realizada.");
  const block = (t: string, v: string) => <Card><CardHead title={t} /><p className="px-5 pb-5 text-sm leading-relaxed whitespace-pre-line">{v || <span className="text-muted">Nada registrado.</span>}</p></Card>;
  return <Page title={m.title} sub={<span className="flex flex-wrap items-center gap-3"><Link href={`/clientes/${m.client_id}`} className="text-gold-ink hover:underline">{m.client_name}</Link><Status options={D.MEETING_STATUS} value={m.status} /><span>{datetime(m.starts_at)}</span></span>} actions={w && <><Button variant="danger" aria-label="Excluir reunião" onClick={() => del("meetings", m.id, "Excluir esta reunião?", () => router.push(`/clientes/${m.client_id}?aba=reunioes`), "Anotações e transcrições serão apagadas. Documentos anexados continuam no cliente.")}><Trash2 />Excluir</Button>{m.status === "agendada" && <Button loading={done.isPending} onClick={() => done.mutate(undefined)}><Check />Marcar como realizada</Button>}<Button variant="primary" onClick={() => setEdit(true)}><Pencil />Editar</Button></>}>
    <div className="grid items-start gap-5 lg:grid-cols-3"><div className="space-y-5 lg:col-span-2">{block("Pauta", m.agenda)}{block("Anotações", m.notes)}{block("Decisões", m.decisions)}<MeetingAi m={m} /><TranscriptBox meetingId={m.id} /></div>
      <div className="space-y-5"><Card><CardHead title="Detalhes" />{(m.meeting_url || m.recording_url) && <div className="flex flex-wrap gap-2 px-5 pb-4">{m.meeting_url && <Button asChild size="sm"><a href={m.meeting_url} target="_blank" rel="noreferrer noopener"><ExternalLink />Entrar na reunião</a></Button>}{m.recording_url && <Button asChild size="sm"><a href={m.recording_url} target="_blank" rel="noreferrer noopener"><Video />Ver gravação</a></Button>}</div>}<Facts items={[["Tipo", D.label(D.MEETING_TYPE, m.meeting_type)], ["Duração", m.duration_minutes && `${m.duration_minutes} min`], ["Responsável", m.owner_name], ["Próxima reunião", m.next_meeting_at && datetime(m.next_meeting_at)], ["Participantes", m.participants]]} /></Card><DocList link={{ meeting_id: m.id, client_id: m.client_id }} category="reuniao" /></div></div>
    <MeetingForm open={edit} onClose={() => setEdit(false)} row={m} /></Page>;
}
