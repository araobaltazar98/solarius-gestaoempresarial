"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Await, Button, Card, Empty, Page, Status } from "@/components/ui";
import { Segments } from "@/features/board";
import { rpc, useAct, useList } from "@/lib/api";
import * as D from "@/lib/domain";
import { datetime } from "@/lib/utils";
export default function Alerts() {
  const [status, setStatus] = useState("aberto"); const [kind, setKind] = useState(""); const q = useList("alerts", { status, kind }); const act = useAct((v: any) => rpc("set_alert", v), "Alerta atualizado."); const re = useAct(() => rpc("refresh_alerts")); useEffect(() => { re.mutate(undefined); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <Page title="Central de alertas" sub="Os alertas se resolvem sozinhos quando a situação é corrigida."><div className="mb-5 flex flex-wrap gap-2"><Segments label="Situação" value={status} onChange={setStatus} items={[["aberto", "Abertos"], ["ignorado", "Ignorados"], ["resolvido", "Resolvidos"]]} /><select aria-label="Tipo" className="field w-auto" value={kind} onChange={(e) => setKind(e.target.value)}><option value="">Todos os tipos</option>{D.ALERT_KIND.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}</select></div>
    <Card><Await q={q}>{(l) => (!l.length ? <Empty title={status === "aberto" ? "Tudo em ordem" : "Nada por aqui"}>{status === "aberto" && "Nenhum contrato vencendo, atraso, tarefa parada ou cliente em risco."}</Empty> : <ul className="divide-y">{l.map((a) => <li key={a.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5 text-sm"><Status options={D.SEVERITY} value={a.severity} /><div className="min-w-0 flex-1 basis-56">{a.link ? <Link href={a.link} className="font-medium hover:underline">{a.title}</Link> : <span className="font-medium">{a.title}</span>}<p className="truncate text-muted">{a.body}</p></div><span className="text-xs text-muted">{D.label(D.ALERT_KIND, a.kind)}, {datetime(a.created_at)}</span>{status !== "resolvido" && <Button size="sm" variant="ghost" onClick={() => act.mutate({ id: a.id, status: status === "aberto" ? "ignorado" : "aberto" })}>{status === "aberto" ? "Ignorar" : "Reabrir"}</Button>}</li>)}</ul>)}</Await></Card></Page>;
}
