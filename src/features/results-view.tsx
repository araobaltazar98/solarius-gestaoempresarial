"use client";
import { ChartCard } from "@/components/charts";
import { Term } from "@/components/term";
import { Card } from "@/components/ui";
import { total } from "@/lib/perf";
import { brl, cn, date, fmt } from "@/lib/utils";
const n = (v: number) => fmt(v); const people = (v: number) => `${n(v)} ${v === 1 ? "pessoa interessada" : "pessoas interessadas"}`;
/** Resultados em português claro: primeiro a frase, depois os números. */
export function ResultsView({ performance, previous = [], targets, days, phrase = true }: { performance: any[]; previous?: any[]; targets: Record<string, number>; days: number; phrase?: boolean }) {
  if (!performance.length) return <Card className="px-6 py-12 text-center"><p className="text-lg font-semibold">Seus resultados vão aparecer aqui</p><p className="mx-auto mt-2 max-w-sm text-muted">Assim que os anúncios começarem a rodar, você acompanha tudo por este link.</p></Card>;
  const t = total(performance), p = previous.length ? total(previous) : null; const cpl = t.leads ? t.investment / t.leads : null, roas = t.revenue != null && t.investment ? t.revenue / t.investment : null; const goalLeads = targets.leads ? (targets.leads * days) / 30 : null;
  const cplNote = cpl != null && targets.cpl ? (cpl <= targets.cpl ? `Dentro do combinado (até ${brl(targets.cpl)})` : `Acima do combinado (${brl(targets.cpl)}). Já estou ajustando.`) : null; const leadsNote = goalLeads && t.leads != null ? (t.leads >= goalLeads ? "Meta batida 🎉" : `Faltam ${n(Math.ceil(goalLeads - t.leads))} para a meta`) : null;
  const diff = p?.leads && t.leads != null ? Math.round(((t.leads - p.leads) / p.leads) * 100) : null;
  const cards: { k: string; label: string; v: string; note?: string | null; good?: boolean }[] = [
    { k: "investment", label: "Investido em anúncios", v: brl(t.investment) }, ...(t.leads != null ? [{ k: "leads", label: "Leads", v: n(t.leads), note: leadsNote, good: Boolean(goalLeads && t.leads >= goalLeads) }] : []), ...(cpl != null ? [{ k: "cpl", label: "CPL", v: brl(cpl), note: cplNote, good: cpl <= (targets.cpl ?? 0) }] : []),
    ...(t.appointments != null ? [{ k: "appointments", label: "Agendamentos", v: n(t.appointments) }] : []), ...(t.sales != null ? [{ k: "sales", label: "Vendas", v: n(t.sales) }] : []), ...(t.revenue != null ? [{ k: "revenue", label: "Faturamento dos anúncios", v: brl(t.revenue) }] : []), ...(roas != null ? [{ k: "roas", label: "ROAS", v: fmt(roas, "x"), note: `Cada R$ 1 virou ${brl(roas)}` }] : [])];
  return <div className="space-y-4">{phrase && t.leads != null && <Card className="p-5"><p className="text-lg leading-relaxed">Nos últimos {days} dias, <b>{brl(t.investment)}</b> em anúncios trouxeram <b>{people(t.leads)}</b>{cpl != null && <>. Cada uma custou <b>{brl(cpl)}</b></>}.</p>{diff != null && diff !== 0 && <p className={cn("mt-1.5", diff > 0 ? "text-ok" : "text-muted")}>{diff > 0 ? `São ${diff}% a mais` : `São ${-diff}% a menos`} que no período anterior.</p>}</Card>}
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3">{cards.map((c) => <Card key={c.k} className="p-4"><p className="text-sm text-muted"><Term k={c.k}>{c.label}</Term></p><p className="mt-0.5 text-xl font-semibold tabular-nums">{c.v}</p>{c.note && <p className={cn("mt-1 text-xs", c.good ? "text-ok" : "text-muted")}>{c.note}</p>}</Card>)}</div>
    {t.leads != null && performance.length > 1 && <ChartCard title="Pessoas interessadas por dia" data={performance.map((r) => ({ label: date(r.day).slice(0, 5), v: r.leads }))} series={[{ key: "v", label: "Pessoas", color: "var(--series-1)" }]} />}</div>;
}
