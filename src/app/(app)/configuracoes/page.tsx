"use client";
import { X } from "lucide-react";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useSession } from "@/components/session";
import { Badge, Button, Card, CardHead, Empty, Page, useConfirm } from "@/components/ui";
import { rpc, useAct } from "@/lib/api";
export default function Config() {
  const { org, orgs, can, owner, smtp, switchOrg } = useSession(); const confirm = useConfirm(); const qc = useQueryClient(); const [name, setName] = useState(org.name); const [days, setDays] = useState<number[]>(org.settings.contract_alert_days); const [d, setD] = useState("");
  const store = useAct(() => rpc("update_organization", { name, contract_alert_days: days }), "Configurações salvas."); const demo = orgs.find((o) => o.is_demo);
  const mk = useAct(() => rpc("create_demo"), "Ambiente de demonstração criado."); const rm = useAct(() => rpc("delete_demo"), "Demonstração excluída.");
  if (!can("settings.manage")) return <Page title="Configurações"><Card><Empty title="Sem permissão">Fale com um administrador.</Empty></Card></Page>;
  const addDay = () => { const n = Number(d); if (Number.isInteger(n) && n > 0 && n <= 365 && !days.includes(n)) setDays([...days, n].sort((a, b) => b - a)); setD(""); };
  return <Page title="Configurações"><div className="max-w-2xl space-y-5">
    <Card><CardHead title="Empresa" /><form className="space-y-5 px-5 pb-5" onSubmit={(e) => { e.preventDefault(); store.mutate(undefined); }}><label className="block text-sm font-medium">Nome<input className="field mt-1.5" value={name} onChange={(e) => setName(e.target.value)} /></label>
      <fieldset><legend className="text-sm font-medium">Alertas de vencimento de contrato</legend><p className="mt-0.5 mb-2 text-sm text-muted">Dias de antecedência. O maior prazo define quando o contrato passa a “Próximo do vencimento”.</p><div className="flex flex-wrap items-center gap-2">{days.map((x) => <span key={x} className="inline-flex items-center gap-1 rounded-lg bg-raised py-1 pr-1 pl-3 text-sm">{x} dias<button type="button" aria-label={`Remover ${x} dias`} className="rounded p-1 text-muted hover:text-ink" onClick={() => setDays(days.filter((y) => y !== x))}><X className="size-3.5" /></button></span>)}<input aria-label="Novo prazo em dias" inputMode="numeric" className="field w-24" placeholder="Dias" value={d} onChange={(e) => setD(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addDay(); } }} /><Button size="sm" disabled={!d} onClick={addDay}>Adicionar</Button></div></fieldset>
      <Button variant="primary" type="submit" loading={store.isPending} disabled={!days.length || name.trim().length < 2}>Salvar</Button></form></Card>
    {owner && <Card><CardHead title="Ambiente de demonstração" hint="Uma empresa separada, com 11 clientes fictícios, para testar sem misturar com seus dados." /><div className="flex flex-wrap gap-2 px-5 pb-5">{demo ? <>{org.id !== demo.id && <Button onClick={() => switchOrg(demo.id)}>Abrir demonstração</Button>}{org.id === demo.id && <Button variant="danger" onClick={() => confirm({ title: "Excluir a demonstração?", body: "Apaga só os dados fictícios. Suas outras empresas não são afetadas.", run: async () => { await rm.mutateAsync(undefined); const o = orgs.find((x) => !x.is_demo); if (o) switchOrg(o.id); } })}>Excluir demonstração</Button>}</> : <Button loading={mk.isPending} onClick={() => mk.mutate(undefined, { onSuccess: async (r) => { await qc.refetchQueries({ queryKey: ["me"] }); switchOrg(r.id); } })}>Criar demonstração</Button>}</div></Card>}
    <Card><CardHead title="Envio de e-mails" hint={smtp ? "Convites e recuperação de senha são enviados por e-mail." : "Sem SMTP configurado. Convites e novas senhas usam links gerados em Equipe. Para ativar, defina SMTP_URL e SMTP_FROM no servidor."}><Badge tone={smtp ? "green" : "amber"}>{smtp ? "Configurado" : "Não configurado"}</Badge></CardHead><div className="pb-1" /></Card></div></Page>;
}
