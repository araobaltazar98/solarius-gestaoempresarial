"use client";
import { ListChecks, Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useSession } from "@/components/session";
import { Await, Bar, Button, Card, Empty, Page, Status } from "@/components/ui";
import { StartOnboarding } from "@/features/start-onboarding";
import { useList } from "@/lib/api";
import { ONBOARDING_STATUS } from "@/lib/domain";
import { date } from "@/lib/utils";
export default function Onboardings() {
  const { can } = useSession(); const [status, setStatus] = useState("em_andamento"); const [open, setOpen] = useState(false); const q = useList("onboarding_instances", { status });
  const w = can("onboarding.write"); const start = w && <Button variant="primary" onClick={() => setOpen(true)}><Plus />Iniciar onboarding</Button>;
  return <Page title="Onboarding" actions={<><Button asChild><Link href="/onboarding/modelos"><ListChecks />Modelos</Link></Button>{start}</>}>
    <div role="group" aria-label="Situação" className="mb-5 flex flex-wrap gap-2">{ONBOARDING_STATUS.map((s) => <Button key={s.value} size="sm" aria-pressed={status === s.value} className={status === s.value ? "border-gold" : "text-muted"} onClick={() => setStatus(s.value)}>{s.label}</Button>)}</div>
    <Await q={q}>{(l) => (!l.length ? <Card><Empty title={status === "em_andamento" ? "Nenhum onboarding em andamento" : "Nada por aqui"} action={status === "em_andamento" && start}>{status === "em_andamento" && "O modelo padrão já vem com as seis etapas, do contrato à ativação."}</Empty></Card> : <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{l.map((i) => <Card key={i.id} className="transition-colors hover:border-muted/60"><Link href={`/onboarding/${i.id}`} className="block p-5"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="truncate font-semibold">{i.client_name}</p><p className="truncate text-sm text-muted">{i.owner_name ?? "Sem responsável"}</p></div>{status !== "em_andamento" && <Status options={ONBOARDING_STATUS} value={i.status} />}</div><div className="mt-4 mb-2 flex justify-between text-sm"><span>{i.done} de {i.total - i.not_applicable} tarefas</span><span className="tabular-nums">{i.progress ?? 0}%</span></div><Bar value={i.progress} tone={i.progress === 100 ? "ok" : "gold"} /><p className="mt-3 flex flex-wrap gap-x-3 text-sm text-muted"><span>{i.days_in} {i.days_in === 1 ? "dia" : "dias"}</span><span>desde {date(i.started_on)}</span>{i.overdue > 0 && <span className="text-bad">{i.overdue} {i.overdue === 1 ? "atrasada" : "atrasadas"}</span>}{i.blocked > 0 && <span className="text-bad">{i.blocked} {i.blocked === 1 ? "bloqueada" : "bloqueadas"}</span>}</p></Link></Card>)}</div>)}</Await>
    <StartOnboarding open={open} onClose={() => setOpen(false)} /></Page>;
}
