"use client";
import { useQuery } from "@tanstack/react-query";
import { Info, X } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { ChartCard } from "@/components/charts";
import { useSession } from "@/components/session";
import { Await, Badge, Button, Card, Empty, Hint, Modal, Page, Skeleton } from "@/components/ui";
import { currentOrg, rpc, useList, useTeam } from "@/lib/api";
import { CLIENT_STATUS, PLATFORMS } from "@/lib/domain";
import { byNiche, byPlatform, computeKpis, ratio, type Facts, type Kpi } from "@/lib/metrics";
import { addDays, cn, date, brl, fmt, monthLabel, today } from "@/lib/utils";

const G = "var(--series-1)", B = "var(--series-2)";
const month = () => today().slice(0, 7) + "-01";
const prev = () => { const e = addDays(month(), -1); return [e.slice(0, 7) + "-01", e]; };
const PRESETS: [string, string, () => string[]][] = [["mes", "Mês atual", () => [month(), today()]], ["anterior", "Mês anterior", prev], ["30", "Últimos 30 dias", () => [addDays(today(), -29), today()]], ["90", "Últimos 90 dias", () => [addDays(today(), -89), today()]], ["ano", "Ano atual", () => [today().slice(0, 4) + "-01-01", today()]], ["custom", "Personalizado", () => [month(), today()]]];

export default function Dashboard() {
  const { can, user, org } = useSession();
  if (!can("clients.read")) return <Page title={`Olá, ${user.name.split(" ")[0]}`}><Card><Empty title="Seu perfil não tem acesso ao dashboard">Fale com um administrador de {org.name}.</Empty></Card></Page>;
  return <Board />;
}
function Board() {
  const { can } = useSession();
  const [preset, setPreset] = useState("mes"); const [[from, to], setRange] = useState<string[]>(() => [month(), today()]);
  const [f, setF] = useState<Record<string, string>>({}); const [open, setOpen] = useState<Kpi | null>(null);
  const clients = useList("clients"); const services = useList("services", {}, can("services.read")); const team = useTeam();
  const valid = !!from && !!to && from <= to;
  const q = useQuery<Facts>({ queryKey: [currentOrg(), "dashboard", from, to, f], queryFn: () => rpc("dashboard", { from, to, ...f }), placeholderData: (p) => p, enabled: valid });
  const niches = useMemo(() => [...new Set((clients.data ?? []).map((c) => c.niche).filter(Boolean))].sort() as string[], [clients.data]);
  const sel = (id: string, label: string, opts: [string, string][]) => <select aria-label={label} className={cn("field w-auto max-w-48", f[id] && "border-gold")} value={f[id] ?? ""} onChange={(e) => { const n = { ...f }; if (e.target.value) n[id] = e.target.value; else delete n[id]; setF(n); }}><option value="">{label}: todos</option>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>;
  return <Page title="Dashboard" sub={valid ? `${date(from)} a ${date(to)}` : "Escolha um período válido"}>
    <div className="mb-5 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap [&>.field]:max-sm:w-full [&>.field]:max-sm:max-w-none">
      <select aria-label="Período" className="field w-auto" value={preset} onChange={(e) => { setPreset(e.target.value); if (e.target.value !== "custom") setRange(PRESETS.find((p) => p[0] === e.target.value)![2]()); }}>{PRESETS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      {preset === "custom" && <><input type="date" aria-label="De" className="field w-auto" value={from} onChange={(e) => setRange([e.target.value, to])} /><input type="date" aria-label="Até" className="field w-auto" value={to} onChange={(e) => setRange([from, e.target.value])} /></>}
      {sel("client_id", "Cliente", (clients.data ?? []).map((c) => [c.id, c.trade_name]))}
      {sel("niche", "Nicho", niches.map((n) => [n, n]))}
      {sel("owner_id", "Responsável", (team.data?.members ?? []).map((m: any) => [m.user_id, m.name]))}
      {can("services.read") && sel("service_id", "Serviço", (services.data ?? []).map((s) => [s.id, s.name]))}
      {sel("status", "Status", CLIENT_STATUS.map((s) => [s.value, s.label]))}
      {Object.keys(f).length > 0 && <Button variant="ghost" onClick={() => setF({})}><X />Limpar</Button>}
    </div>
    {!q.data && !q.error ? <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-28" />)}</div> :
    <Await q={q}>{(d) => !d.clients.length && !Object.keys(f).length ? <Card><Empty title="Seu dashboard começa pelo primeiro cliente" action={<Button asChild variant="primary"><Link href="/clientes">Cadastrar cliente</Link></Button>}>Os indicadores são calculados a partir dos clientes e contratos cadastrados. Para testar com dados fictícios, crie o ambiente de demonstração em Configurações.</Empty></Card> : <Body d={d} from={from} to={to} onOpen={setOpen} />}</Await>}
    <Modal side open={!!open} onClose={() => setOpen(null)} title={open?.label} description={open?.formula}>{open && <div className="space-y-5">
      <div><p className="text-3xl font-semibold tabular-nums">{open.value == null ? "Dados insuficientes" : fmt(open.value, open.format)}</p>{open.parts.length > 0 && <dl className="mt-3 space-y-1.5 text-sm">{open.parts.map(([k, v, x]) => <div key={k} className="flex justify-between gap-4"><dt className="text-muted">{k}</dt><dd className="tabular-nums">{fmt(v, x)}</dd></div>)}</dl>}</div>
      <div><h3 className="mb-2 text-sm font-semibold">{open.records.length} {open.records.length === 1 ? "registro" : "registros"}</h3><ul className="divide-y border-y">{open.records.map((r, i) => <li key={r.id + i}><Link href={`/clientes/${r.id}`} className="flex justify-between gap-4 py-2.5 text-sm hover:text-gold-ink"><span className="truncate">{r.name}</span><span className="text-muted tabular-nums">{fmt(r.detail, r.format)}</span></Link></li>)}</ul></div></div>}</Modal>
  </Page>;
}
function Body({ d, from, to, onOpen }: { d: Facts; from: string; to: string; onOpen: (k: Kpi) => void }) {
  const kpis = computeKpis(d, from, to).filter((k) => !k.money || d.money);
  const hist = d.history.map((h) => ({ ...h, label: monthLabel(h.month), churn: ratio(h.lost, h.base) }));
  const labels = Object.fromEntries(PLATFORMS.map((p) => [p.value, p.label]));
  const Tile = ({ k, big }: { k: Kpi; big?: boolean }) => <div className={cn("relative rounded-xl border bg-panel transition-colors hover:border-muted/60", big ? "p-5" : "p-4")}>
    <div className="flex items-center gap-1.5 text-sm text-muted"><span className="min-w-0">{k.label}</span><Hint text={k.formula}><button aria-label={`Fórmula: ${k.label}`} className="relative z-10 shrink-0"><Info className="size-3.5" /></button></Hint></div>
    <button onClick={() => onOpen(k)} aria-label={`Ver registros de ${k.label}`} className="mt-1.5 block w-full text-left after:absolute after:inset-0 after:rounded-xl"><span className={cn("block truncate font-semibold tracking-tight tabular-nums", k.value == null ? "text-sm font-medium text-muted" : big ? "text-2xl" : "text-xl")}>{k.value == null ? "Dados insuficientes" : fmt(k.value, k.format)}</span></button></div>;
  const lead = d.money ? ["mrr", "arr", "ticket", "committed"] : ["active", "new", "onboarding", "churn"];
  return <div className="space-y-5">
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{lead.map((x) => <Tile key={x} big k={kpis.find((k) => k.key === x)!} />)}</div>
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">{kpis.filter((k) => !lead.includes(k.key)).map((k) => <Tile key={k.key} k={k} />)}</div>
    <div className="grid gap-5 lg:grid-cols-2">
      {d.money && <ChartCard title="Evolução do MRR" hint="Últimos 12 meses" data={hist} series={[{ key: "mrr", label: "MRR", color: G }]} format="brl" kind="line" empty="Cadastre contratos ativos para ver a evolução." />}
      <ChartCard title="Clientes na carteira" hint="No fim de cada mês" data={hist} series={[{ key: "active", label: "Clientes", color: G }]} kind="line" />
      {d.money && <ChartCard title="Previsão contratual de receita" hint="Próximos 12 meses" data={d.forecast!.map((x) => ({ ...x, label: monthLabel(x.month) }))} series={[{ key: "committed", label: "Contratada", color: G }, { key: "renewal", label: "Se renovar automaticamente", color: B }]} format="brl" kind="stack" empty="Sem contratos vigentes nos próximos meses." />}
      <ChartCard title="Entradas e saídas" hint="Clientes por mês" data={hist} series={[{ key: "new", label: "Novos", color: G }, { key: "lost", label: "Perdidos", color: B }]} />
      <ChartCard title="Churn mensal de clientes" hint="Perdidos ÷ base no início do mês" data={hist} series={[{ key: "churn", label: "Churn", color: G }]} format="pct" kind="line" empty="Ainda não há perdas registradas no período." />
      <ChartCard title="Clientes por nicho" hint="Ativos e em onboarding" data={byNiche(d)} x="name" series={[{ key: "value", label: "Clientes", color: G }]} kind="rows" />
      <ChartCard title="Verba de mídia por plataforma" hint="Dinheiro dos clientes, fora da receita" data={byPlatform(d, labels)} x="name" series={[{ key: "value", label: "Verba mensal", color: G }]} format="brl" kind="rows" empty="Informe a verba de mídia nos clientes." />
      {d.expiring && <Card><header className="flex items-center justify-between px-5 pt-4 pb-3"><h2 className="font-semibold">Contratos a vencer</h2><Link href="/contratos" className="text-sm text-gold-ink hover:underline">Ver contratos</Link></header>{!d.expiring.length ? <Empty title="Nenhum vencimento próximo">Os alertas seguem os prazos definidos em Configurações.</Empty> : <ul className="divide-y border-t">{d.expiring.slice(0, 6).map((x) => <li key={x.id}><Link href={`/contratos/${x.id}`} className="flex items-center gap-4 px-5 py-3 text-sm hover:bg-raised/60"><span className="min-w-0 flex-1"><span className="block truncate">{x.client}</span><span className="text-xs text-muted">{x.number} · {brl(x.amount)}/mês{x.auto_renew ? " · renova sozinho" : ""}</span></span><Badge tone={x.days < 0 || x.days <= 15 ? "red" : "amber"}>{x.days < 0 ? `venceu há ${-x.days} d` : x.days === 0 ? "vence hoje" : `${x.days} dias`}</Badge></Link></li>)}</ul>}</Card>}
    </div></div>;
}
