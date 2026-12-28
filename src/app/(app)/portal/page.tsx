"use client";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { useState } from "react";
import { useSession } from "@/components/session";
import { Await, Button, Card, CardHead, Empty, Page } from "@/components/ui";
import { currentOrg, openDocument, rpc } from "@/lib/api";
import { ResultsView } from "@/features/results-view";
import { bytes, date, datetime } from "@/lib/utils";
export default function Portal() {
  const { user } = useSession(); const [client, setClient] = useState(""); const [days, setDays] = useState(30); const q = useQuery<any>({ queryKey: [currentOrg(), "portal", client, days], queryFn: () => rpc("portal", { client_id: client, days }), placeholderData: (x: any) => x });
  return <Await q={q} rows={8}>{(d) => { return <Page title={d.client.name} sub={`Olá, ${user.name.split(" ")[0]}. Aqui estão os seus resultados.`} actions={<>{d.clients.length > 1 && <select aria-label="Empresa" className="field w-auto" value={d.client.id} onChange={(e) => setClient(e.target.value)}>{d.clients.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}<select aria-label="Período" className="field w-auto" value={days} onChange={(e) => setDays(Number(e.target.value))}>{[7, 30, 90].map((n) => <option key={n} value={n}>Últimos {n} dias</option>)}</select></>}><div className="space-y-5">
    <ResultsView performance={d.performance} targets={d.targets} days={days} />
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <Card><CardHead title="Próximas reuniões" />{d.meetings.length ? <ul className="divide-y border-t text-sm">{d.meetings.map((m: any) => <li key={m.id} className="flex items-center gap-3 px-5 py-3"><div className="flex-1"><p className="font-medium">{m.title}</p><p className="text-muted">{datetime(m.starts_at)}</p></div>{m.url && <Button size="sm" asChild><a href={m.url} target="_blank" rel="noreferrer noopener">Entrar</a></Button>}</li>)}</ul> : <p className="px-5 pb-5 text-sm text-muted">Nenhuma reunião agendada.</p>}</Card>
      <Card><CardHead title="Documentos" />{d.documents.length ? <ul className="divide-y border-t text-sm">{d.documents.map((x: any) => <li key={x.id} className="flex items-center gap-3 py-2 pr-2 pl-5"><span className="min-w-0 flex-1"><span className="block truncate">{x.name}</span><span className="text-xs text-muted">{bytes(x.size)}, {date(x.created_at)}</span></span><Button variant="ghost" size="icon" aria-label={`Baixar ${x.name}`} onClick={() => openDocument(x.id)}><Download /></Button></li>)}</ul> : <p className="px-5 pb-5 text-sm text-muted">Nenhum documento compartilhado.</p>}</Card></div></div></Page>; }}</Await>;
}
