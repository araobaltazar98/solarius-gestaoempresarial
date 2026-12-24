"use client";
import { useState, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { fmt, compactBrl } from "@/lib/utils";
import { Button, Card, CardHead, Empty } from "./ui";

export type Series = { key: string; label: string; color: string };
const tick = { fill: "var(--muted)", fontSize: 11 };
const Tip = ({ active, payload, label, f, series }: any) => active && payload?.length ? <div className="rounded-lg border bg-raised px-3 py-2 text-xs shadow-xl"><p className="mb-1 text-muted">{label}</p>{series.map((s: Series) => { const p = payload.find((x: any) => x.dataKey === s.key); return p ? <p key={s.key} className="flex items-center gap-2"><span aria-hidden className="size-2 rounded-sm" style={{ background: s.color }} />{series.length > 1 && s.label}<b className="ml-auto pl-3 tabular-nums">{fmt(p.value, f)}</b></p> : null; })}</div> : null;

/** Gráfico com dica ao passar o mouse e alternância para tabela (leitura por teclado e leitor de tela). */
export function ChartCard({ title, hint, data, series, format = "int", kind = "bar", x = "label", empty }: { title: string; hint?: ReactNode; data: any[] | null; series: Series[]; format?: string; kind?: "bar" | "stack" | "line" | "rows"; x?: string; empty?: string }) {
  const [table, setTable] = useState(false);
  const has = !!data?.some((d) => series.some((s) => d[s.key] != null && d[s.key] !== 0));
  const axis = (v: number) => (format === "brl" ? compactBrl(v) : fmt(v, format));
  const common = { data: data ?? [], margin: { top: 8, right: 12, bottom: 0, left: 0 } };
  const grid = <CartesianGrid vertical={false} stroke="var(--line)" />;
  const xa = <XAxis dataKey={x} tick={tick} tickLine={false} axisLine={{ stroke: "var(--line)" }} minTickGap={12} />;
  const ya = <YAxis tick={tick} tickLine={false} axisLine={false} width={format === "brl" ? 72 : 40} tickFormatter={axis} allowDecimals={format === "pct"} />;
  const max = Math.max(...(data ?? []).map((d) => d[series[0].key] ?? 0), 1);
  return <Card className="flex min-w-0 flex-col"><CardHead title={title} hint={hint}>{has && <Button size="sm" variant="ghost" onClick={() => setTable(!table)}>{table ? "Ver gráfico" : "Ver tabela"}</Button>}</CardHead>
    <div className="flex-1 px-4 pb-4">{!has ? <Empty title="Dados insuficientes">{empty}</Empty> : table ? <div className="max-h-64 overflow-auto"><table className="w-full text-sm"><thead><tr className="border-b text-left text-xs text-muted"><th className="py-2 font-medium" />{series.map((s) => <th key={s.key} className="py-2 text-right font-medium">{s.label}</th>)}</tr></thead><tbody>{data!.map((d) => <tr key={d[x]} className="border-b last:border-0"><th scope="row" className="py-2 text-left font-normal">{d[x]}</th>{series.map((s) => <td key={s.key} className="py-2 text-right tabular-nums">{fmt(d[s.key], format)}</td>)}</tr>)}</tbody></table></div>
      : kind === "rows" ? <ul className="space-y-3 pt-1">{data!.slice(0, 8).map((d) => <li key={d[x]}><div className="mb-1 flex justify-between gap-3 text-sm"><span className="truncate">{d[x]}</span><span className="tabular-nums">{fmt(d[series[0].key], format)}</span></div><div className="h-2 rounded-full bg-raised"><div className="h-full rounded-full" style={{ width: `${(100 * d[series[0].key]) / max}%`, background: series[0].color }} /></div></li>)}</ul>
      : <>{series.length > 1 && <ul className="mb-2 flex flex-wrap gap-4 text-xs text-muted">{series.map((s) => <li key={s.key} className="flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-sm" style={{ background: s.color }} />{s.label}</li>)}</ul>}
        <div className="h-60" role="img" aria-label={`${title}. Use “Ver tabela” para os valores.`}><ResponsiveContainer width="100%" height="100%">{kind === "line"
          ? <LineChart {...common}>{grid}{xa}{ya}<Tooltip content={<Tip f={format} series={series} />} cursor={{ stroke: "var(--muted)" }} />{series.map((s) => <Line key={s.key} dataKey={s.key} stroke={s.color} strokeWidth={2} dot={false} activeDot={{ r: 5, stroke: "var(--panel)", strokeWidth: 2 }} isAnimationActive={false} />)}</LineChart>
          : <BarChart {...common}>{grid}{xa}{ya}<Tooltip content={<Tip f={format} series={series} />} cursor={{ fill: "var(--raised)", stroke: "none" }} />{series.map((s, i) => <Bar key={s.key} dataKey={s.key} stackId={kind === "stack" ? "a" : undefined} fill={s.color} stroke="var(--panel)" strokeWidth={kind === "stack" ? 1 : 0} radius={i === series.length - 1 ? [4, 4, 0, 0] : 0} maxBarSize={28} isAnimationActive={false} />)}</BarChart>}</ResponsiveContainer></div></>}</div></Card>;
}
