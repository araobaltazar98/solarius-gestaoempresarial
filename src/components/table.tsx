"use client";
import { flexRender, getCoreRowModel, getPaginationRowModel, getSortedRowModel, useReactTable, type ColumnDef, type SortingState, type VisibilityState } from "@tanstack/react-table";
import { ArrowDown, ArrowUp, Bookmark, ChevronLeft, ChevronRight, Columns3, Download, Search, Trash2, X } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { destroy, save, useAct, useList } from "@/lib/api";
import type { Option } from "@/lib/domain";
import { cn, downloadCsv, normalize } from "@/lib/utils";
import { Button, CheckItem, Card, Dropdown, Empty, Failure, Item, Loading, Modal } from "./ui";

export type Col<T = any> = { id: string; head: string; value: (r: T) => string | number | null | undefined; cell?: (r: T) => ReactNode; csv?: (r: T) => unknown; right?: boolean; hidden?: boolean; mobile?: boolean };
export type Filter<T = any> = { id: string; label: string; options: Option[]; match: (r: T, v: string) => boolean };

export function DataTable<T extends { id: string | number }>({ module, query, cols, filters = [], onRow, empty, actions, bulk, searchPlaceholder = "Buscar", initialSort }: {
  module: string; query: { data?: T[]; error: Error | null; refetch: () => unknown }; cols: Col<T>[]; filters?: Filter<T>[]; onRow?: (r: T) => void; empty: ReactNode; actions?: (r: T) => ReactNode; bulk?: (rows: T[], clear: () => void) => ReactNode; searchPlaceholder?: string; initialSort?: SortingState;
}) {
  const [sorting, setSorting] = useState<SortingState>(initialSort ?? []);
  const [visible, setVisible] = useState<VisibilityState>(() => Object.fromEntries(cols.filter((c) => c.hidden).map((c) => [c.id, false])));
  const [text, setText] = useState(""); const [active, setActive] = useState<Record<string, string>>({});
  const [picked, setPicked] = useState<string[]>([]);
  const [naming, setNaming] = useState(false); const [name, setName] = useState("");
  const saved = useList("saved_filters", { module });
  const store = useAct(() => save("saved_filters", undefined, { module, name, payload: { active, text, sorting, visible } }), "Filtro salvo.");
  const drop = useAct((id: string) => destroy("saved_filters", id), "Filtro excluído.");
  const rows = useMemo(() => {
    const t = normalize(text);
    return (query.data ?? []).filter((r) => filters.every((f) => !active[f.id] || f.match(r, active[f.id])) && (!t || cols.some((c) => normalize(c.value(r)).includes(t))));
  }, [query.data, text, active]); // eslint-disable-line react-hooks/exhaustive-deps
  const columns = useMemo<ColumnDef<T>[]>(() => cols.map((c) => ({ id: c.id, header: c.head, accessorFn: (r) => c.value(r) ?? undefined, sortUndefined: "last", sortingFn: (a, b, id) => { const x = a.getValue(id), y = b.getValue(id); return typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "pt-BR", { numeric: true }); }, cell: ({ row }) => (c.cell ? c.cell(row.original) : (c.value(row.original) ?? <span className="text-muted">—</span>)), meta: c })), [cols]);
  const table = useReactTable({ data: rows, columns, state: { sorting, columnVisibility: visible }, onSortingChange: setSorting, onColumnVisibilityChange: setVisible, getCoreRowModel: getCoreRowModel(), getSortedRowModel: getSortedRowModel(), getPaginationRowModel: getPaginationRowModel(), initialState: { pagination: { pageSize: 25 } }, getRowId: (r) => String(r.id) });
  if (query.error && !query.data) return <Card><Failure error={query.error} retry={() => query.refetch()} /></Card>;
  if (!query.data) return <Card><Loading rows={7} /></Card>;
  if (!query.data.length) return <Card>{empty}</Card>;
  const dirty = !!text || Object.values(active).some(Boolean);
  const { pageIndex, pageSize } = table.getState().pagination;
  const chosen = bulk ? rows.filter((r) => picked.includes(String(r.id))) : []; const page = table.getRowModel().rows.map((r) => r.id); const all = page.length > 0 && page.every((i) => picked.includes(i));
  return <Card>
    <div className="flex flex-wrap items-center gap-2 border-b p-3">
      <label className="relative min-w-44 flex-1 sm:max-w-xs"><Search aria-hidden className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" /><input className="field pl-9" value={text} onChange={(e) => setText(e.target.value)} placeholder={searchPlaceholder} aria-label={searchPlaceholder} /></label>
      {filters.map((f) => <select key={f.id} aria-label={f.label} className={cn("field w-auto max-w-44", active[f.id] && "border-gold")} value={active[f.id] ?? ""} onChange={(e) => setActive({ ...active, [f.id]: e.target.value })}><option value="">{f.label}: todos</option>{f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>)}
      {dirty && <Button variant="ghost" size="sm" onClick={() => { setText(""); setActive({}); }}><X />Limpar</Button>}
      <div className="ml-auto flex gap-1">
        <Dropdown trigger={<Button variant="ghost" size="icon" aria-label="Filtros salvos"><Bookmark /></Button>}>
          {saved.data?.map((s) => <Item key={s.id} onSelect={() => { const p = s.payload; setActive(p.active ?? {}); setText(p.text ?? ""); setSorting(p.sorting ?? []); setVisible(p.visible ?? {}); }}><span className="flex-1">{s.name}</span><button aria-label={`Excluir filtro ${s.name}`} className="text-muted hover:text-bad" onClick={(e) => { e.stopPropagation(); drop.mutate(s.id); }}><Trash2 /></button></Item>)}
          <Item onSelect={() => { setName(""); setNaming(true); }}><Bookmark />Salvar visão atual</Item>
        </Dropdown>
        <Dropdown trigger={<Button variant="ghost" size="icon" aria-label="Escolher colunas"><Columns3 /></Button>}>{table.getAllLeafColumns().map((c) => <CheckItem key={c.id} checked={c.getIsVisible()} onCheckedChange={(v) => c.toggleVisibility(!!v)}>{(c.columnDef.meta as Col).head}</CheckItem>)}</Dropdown>
        <Button variant="ghost" size="icon" aria-label="Exportar CSV" onClick={() => { const v = table.getVisibleLeafColumns().map((c) => c.columnDef.meta as Col<T>); downloadCsv(`${module}-${new Date().toISOString().slice(0, 10)}`, v.map((c) => c.head), table.getSortedRowModel().rows.map((r) => v.map((c) => (c.csv ?? c.value)(r.original)))); }}><Download /></Button>
      </div>
    </div>
    {bulk && chosen.length > 0 && <div role="status" className="flex flex-wrap items-center gap-2 border-b bg-raised/60 px-4 py-2 text-sm"><span className="mr-auto">{chosen.length} {chosen.length === 1 ? "selecionado" : "selecionados"}</span><Button variant="ghost" size="sm" onClick={() => setPicked([])}>Limpar seleção</Button>{bulk(chosen, () => setPicked([]))}</div>}
    {!rows.length ? <Empty title="Nada encontrado">Ajuste a busca ou os filtros.</Empty> : <div className="overflow-x-auto"><table className="w-full text-sm">
      <thead><tr className="border-b text-left text-xs text-muted">{bulk && <th className="w-10 pl-4"><input type="checkbox" className="block size-4 accent-[var(--gold)]" aria-label="Selecionar todos desta página" checked={all} onChange={() => setPicked(all ? picked.filter((i) => !page.includes(i)) : [...new Set([...picked, ...page])])} /></th>}{table.getHeaderGroups()[0].headers.map((h) => { const c = h.column.columnDef.meta as Col; const s = h.column.getIsSorted(); return <th key={h.id} aria-sort={s === "asc" ? "ascending" : s === "desc" ? "descending" : "none"} className={cn("px-4 py-2.5 font-medium whitespace-nowrap", c.right && "text-right")}><button className="inline-flex items-center gap-1 hover:text-ink" onClick={h.column.getToggleSortingHandler()}>{c.head}{s === "asc" ? <ArrowUp className="size-3" /> : s === "desc" ? <ArrowDown className="size-3" /> : null}</button></th>; })}{actions && <th className="w-12"><span className="sr-only">Ações</span></th>}</tr></thead>
      <tbody>{table.getRowModel().rows.map((r) => <tr key={r.id} className={cn("border-b last:border-0", onRow && "cursor-pointer hover:bg-raised/60")} onClick={() => onRow?.(r.original)}>
        {bulk && <td className="w-10 pl-4" onClick={(e) => e.stopPropagation()}><input type="checkbox" className="block size-4 accent-[var(--gold)]" aria-label={`Selecionar ${String(cols[0].value(r.original) ?? "")}`} checked={picked.includes(r.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, r.id] : picked.filter((i) => i !== r.id))} /></td>}
        {r.getVisibleCells().map((c, i) => <td key={c.id} className={cn("max-w-72 truncate px-4 py-3", (c.column.columnDef.meta as Col).right && "text-right tabular-nums")}>{i === 0 && onRow ? <button className="max-w-full truncate text-left font-medium hover:underline" onClick={(e) => { e.stopPropagation(); onRow(r.original); }}>{flexRender(c.column.columnDef.cell, c.getContext())}</button> : flexRender(c.column.columnDef.cell, c.getContext())}</td>)}
        {actions && <td className="px-2" onClick={(e) => e.stopPropagation()}>{actions(r.original)}</td>}</tr>)}</tbody></table></div>}
    <div className="flex items-center justify-between gap-3 border-t px-4 py-2.5 text-xs text-muted"><span aria-live="polite">{rows.length ? `${pageIndex * pageSize + 1}–${Math.min((pageIndex + 1) * pageSize, rows.length)} de ${rows.length}` : "0 registros"}</span>{table.getPageCount() > 1 && <div className="flex gap-1"><Button variant="ghost" size="icon" aria-label="Página anterior" disabled={!table.getCanPreviousPage()} onClick={() => table.previousPage()}><ChevronLeft /></Button><Button variant="ghost" size="icon" aria-label="Próxima página" disabled={!table.getCanNextPage()} onClick={() => table.nextPage()}><ChevronRight /></Button></div>}</div>
    <Modal open={naming} onClose={() => setNaming(false)} title="Salvar visão atual" description="Guarda busca, filtros, ordenação e colunas. Só você vê." footer={<Button variant="primary" loading={store.isPending} disabled={!name.trim()} onClick={() => store.mutate(undefined, { onSuccess: () => setNaming(false) })}>Salvar</Button>}><label className="text-sm font-medium">Nome<input autoFocus className="field mt-1.5" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} /></label></Modal>
  </Card>;
}
