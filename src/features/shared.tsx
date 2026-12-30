"use client";
import { Download, FileUp, Loader2, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";
import { FormSheet } from "@/components/form";
import { useSession } from "@/components/session";
import { Await, Badge, Button, Card, CardHead, Dropdown, Empty, Item, Modal, useConfirm } from "@/components/ui";
import { api, destroy, openDocument, save, useAct, useList } from "@/lib/api";
import * as D from "@/lib/domain";
import { bytes, datetime, normalize } from "@/lib/utils";
import * as F from "./fields";

const S = D.schemas;
type P = { open: boolean; onClose: () => void; row?: any; clientId?: string };

export function ClientForm({ open, onClose, row, fields = [...F.clientMain, ...F.clientRelation], title }: P & { fields?: typeof F.clientMain; title?: string }) {
  const router = useRouter(); const all = useList("clients", {}, open);
  // Nichos já usados entram na lista, antes de "Outros"
  const list = (f: (typeof fields)[number]) => { const base = f.list!.slice(0, -1); const has = new Set(f.list!.map((x) => x.toLowerCase())); const used = (all.data ?? []).map((c) => String(c.niche ?? "").trim()).filter((n) => n && !has.has(n.toLowerCase()) && has.add(n.toLowerCase())); return [...base, ...used.sort((a, b) => a.localeCompare(b, "pt-BR")), "Outros"]; };
  return <FormSheet open={open} onClose={onClose} title={title ?? (row ? "Editar cliente" : "Novo cliente")} description={row ? undefined : "Comece pelo essencial. Estratégia, mídia e contatos ficam na página do cliente."} fields={fields.map((f) => (f.name === "niche" && f.list ? { ...f, list: list(f) } : f))} schema={S.clients} initial={row ?? { status: "onboarding" }} fixed={row ? undefined : { media_budget_by_platform: {} }} success={row ? "Cliente atualizado." : "Cliente cadastrado."}
    onSave={async (v) => { const r = await save("clients", row?.id, v); if (!row) router.push(`/clientes/${r.id}`); }} />;
}
export function ContractForm({ open, onClose, row, clientId }: P) {
  const router = useRouter(); const live = row && !["rascunho", "em_negociacao", "aguardando_assinatura"].includes(row.status);
  const fields = F.contract(!!row, live).filter((f) => !(f.name === "client_id" && (clientId || live)));
  return <FormSheet open={open} onClose={onClose} title={row ? `Editar ${row.number}` : "Novo contrato"} fields={fields} schema={S.contracts} initial={row ? { ...row, change_kind: null, change_effective_on: null, change_note: null } : { contract_type: "recorrente", status: "rascunho", billing_interval_months: 1 }} fixed={!row && clientId ? { client_id: clientId } : undefined} success={row ? "Contrato atualizado." : "Contrato criado."}
    onSave={async (v) => {
      if (["ativo", "suspenso"].includes(v.status) && !v.start_date) throw new Error("Informe a data de início para ativar o contrato.");
      if (v.start_date && v.end_date && v.end_date < v.start_date) throw new Error("O término precisa ser depois do início.");
      const r = await save("contracts", row?.id, v); if (!row) router.push(`/contratos/${r.id}`);
    }} />;
}
export const MeetingForm = ({ open, onClose, row, clientId }: P) => { const router = useRouter(); return <FormSheet open={open} onClose={onClose} title={row ? "Editar reunião" : "Nova reunião"} fields={F.meeting.filter((f) => !(f.name === "client_id" && clientId))} schema={S.meetings} initial={row ?? { meeting_type: "acompanhamento", status: "agendada", duration_minutes: 45 }} fixed={!row && clientId ? { client_id: clientId } : undefined} success={row ? "Reunião atualizada." : "Reunião criada."} onSave={async (v) => { const r = await save("meetings", row?.id, v); if (!row) router.push(`/reunioes/${r.id}`); }} />; };

export function RowMenu({ onEdit, onDelete, name, extra }: { onEdit?: () => void; onDelete?: () => void; name: string; extra?: ReactNode }) {
  if (!onEdit && !onDelete && !extra) return null;
  return <Dropdown trigger={<Button variant="ghost" size="icon" aria-label={`Ações: ${name}`}><MoreHorizontal /></Button>}>{extra}{onEdit && <Item onSelect={onEdit}><Pencil />Editar</Item>}{onDelete && <Item danger onSelect={onDelete}><Trash2 />Excluir</Item>}</Dropdown>;
}
/** Exclusão com confirmação padrão. */
export function useDelete() {
  const confirm = useConfirm(); const act = useAct(({ r, id }: { r: string; id: string }) => (r === "documents" ? api(`/documents/${id}`, { method: "DELETE" }) : destroy(r, id)), "Excluído.");
  return (r: string, id: string, title: string, after?: () => void, body?: ReactNode) => confirm({ title, body, run: async () => { await act.mutateAsync({ r, id }); after?.(); } });
}

export function Uploader({ link = {}, category, label = "Enviar arquivo", primary }: { link?: Record<string, string>; category?: string; label?: string; primary?: boolean }) {
  const [open, setOpen] = useState(false); const [files, setFiles] = useState<File[]>([]); const [cat, setCat] = useState(category ?? "outro"); const [client, setClient] = useState(""); const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null); const clients = useList("clients", {}, open && !Object.keys(link).length);
  const up = useAct(async () => { for (const f of files) { const d = new FormData(); d.set("file", f); d.set("category", cat); Object.entries(link).forEach(([k, v]) => d.set(k, v)); if (client) d.set("client_id", client); await api("/files", { form: d }); setFiles((x) => x.filter((y) => y !== f)); } }, "Enviado.");
  return <><Button variant={primary ? "primary" : "secondary"} onClick={() => { setFiles([]); setOpen(true); }}><FileUp />{label}</Button>
    <Modal open={open} onClose={() => !up.isPending && setOpen(false)} title="Enviar arquivo" footer={<Button variant="primary" disabled={!files.length} loading={up.isPending} onClick={() => up.mutate(undefined, { onSuccess: () => setOpen(false) })}>Enviar{files.length > 1 ? ` ${files.length} arquivos` : ""}</Button>}>
      <div className="space-y-4"><button onClick={() => input.current?.click()} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); setFiles([...e.dataTransfer.files]); }} className={`w-full rounded-lg border border-dashed px-4 py-8 text-center text-sm ${over ? "border-gold bg-gold/5" : "hover:bg-raised/50"}`}>{files.length ? files.map((f) => <span key={f.name} className="block truncate">{f.name} <span className="text-muted">({bytes(f.size)})</span></span>) : <>Arraste para cá ou <span className="text-gold-ink">escolha no computador</span><span className="mt-1 block text-xs text-muted">PDF, Word, Excel, PowerPoint, imagem, áudio, vídeo ou ZIP, até 25 MB</span></>}</button>
        <input ref={input} type="file" multiple hidden aria-label="Arquivos" onChange={(e) => setFiles([...(e.target.files ?? [])])} />
        <label className="block text-sm font-medium">Categoria<select className="field mt-1.5" value={cat} onChange={(e) => setCat(e.target.value)}>{D.DOC_CATEGORY.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select></label>
        {!Object.keys(link).length && <label className="block text-sm font-medium">Cliente<select className="field mt-1.5" value={client} onChange={(e) => setClient(e.target.value)}><option value="">Nenhum (documento interno)</option>{clients.data?.map((c) => <option key={c.id} value={c.id}>{c.trade_name}</option>)}</select></label>}</div></Modal></>;
}
export function DocActions({ d }: { d: any }) {
  const { can } = useSession(); const del = useDelete(); const open = useAct(() => openDocument(d.id));
  return <div className="flex justify-end"><Button variant="ghost" size="icon" aria-label={`Baixar ${d.name}`} disabled={open.isPending} onClick={() => open.mutate(undefined)}>{open.isPending ? <Loader2 className="animate-spin" /> : <Download />}</Button>{can("documents.write") && <Button variant="ghost" size="icon" aria-label={`Excluir ${d.name}`} onClick={() => del("documents", d.id, `Excluir “${d.name}”?`)}><Trash2 /></Button>}</div>;
}
export function DocList({ link, category, title = "Documentos", filter }: { link: Record<string, string>; category?: string; title?: string; filter?: Record<string, string> }) {
  const { can } = useSession(); const q = useList("documents", filter ?? link, can("documents.read")); const share = useAct((d: any) => api(`/documents/${d.id}`, { method: "PATCH", body: { shared_with_client: !d.shared_with_client } }), "Compartilhamento atualizado.");
  if (!can("documents.read")) return null;
  return <Card><CardHead title={title}>{can("documents.write") && <Uploader link={link} category={category} />}</CardHead><Await q={q} rows={2}>{(l) => (l.length ? <ul className="divide-y border-t">{l.map((d) => <li key={d.id} className="flex items-center gap-3 py-2 pr-2 pl-5 text-sm"><span className="min-w-0 flex-1"><span className="block truncate">{d.name}</span><span className="text-xs text-muted">{D.label(D.DOC_CATEGORY, d.category)} · {bytes(d.size_bytes)} · {datetime(d.created_at)}</span></span>{d.client_id && can("documents.write") && <Button size="sm" variant="ghost" aria-pressed={d.shared_with_client} className={d.shared_with_client ? "text-gold-ink" : ""} onClick={() => share.mutate(d)}>{d.shared_with_client ? "No portal" : "Compartilhar"}</Button>}<DocActions d={d} /></li>)}</ul> : <Empty title="Nenhum documento">Arquivos ficam em armazenamento privado, com link de download temporário.</Empty>)}</Await></Card>;
}

export function TranscriptBox({ meetingId }: { meetingId: string }) {
  const { can } = useSession(); const q = useList("meeting_transcripts", { meeting_id: meetingId }); const del = useDelete();
  const [draft, setDraft] = useState<{ source: string; file_name?: string; content: string } | null>(null); const [find, setFind] = useState(""); const file = useRef<HTMLInputElement>(null);
  const read = useAct(async (f: File) => { const d = new FormData(); d.set("file", f); setDraft(await api("/transcripts", { form: d })); });
  const store = useAct(() => save("meeting_transcripts", undefined, { ...draft, meeting_id: meetingId }), "Transcrição salva.");
  const w = can("meetings.write");
  return <Card><CardHead title="Transcrição" hint="Importe TXT, DOCX ou PDF, ou cole o texto.">{w && <><Button loading={read.isPending} onClick={() => file.current?.click()}><FileUp />Importar</Button><Button onClick={() => setDraft({ source: "texto", content: "" })}>Colar texto</Button><input ref={file} hidden type="file" accept=".txt,.docx,.pdf" aria-label="Arquivo de transcrição" onChange={(e) => { const f = e.target.files?.[0]; if (f) read.mutate(f); e.target.value = ""; }} /></>}</CardHead>
    <Await q={q} rows={2}>{(l) => (!l.length ? <Empty title="Nenhuma transcrição" /> : <div className="space-y-4 px-5 pb-5"><input className="field" placeholder="Buscar na transcrição" aria-label="Buscar na transcrição" value={find} onChange={(e) => setFind(e.target.value)} />{l.map((t) => { const lines = (t.content as string).split("\n").filter((x) => x.trim() && (!find || normalize(x).includes(normalize(find)))); return <article key={t.id} className="rounded-lg border"><header className="flex items-center gap-2 border-b py-1.5 pr-1.5 pl-4 text-xs text-muted"><span className="flex-1 truncate">{t.file_name ?? "Texto colado"} · {t.author} · {datetime(t.created_at)}{find && ` · ${lines.length} trecho(s)`}</span>{w && <Button variant="ghost" size="icon" aria-label="Excluir transcrição" onClick={() => del("meeting_transcripts", t.id, "Excluir esta transcrição?")}><Trash2 /></Button>}</header><div tabIndex={0} className="max-h-96 overflow-y-auto px-4 py-3 text-sm leading-relaxed whitespace-pre-line">{lines.join("\n") || <span className="text-muted">Nenhum trecho com “{find}”.</span>}</div></article>; })}</div>)}</Await>
    <Modal wide open={!!draft} onClose={() => setDraft(null)} title="Revisar transcrição" description="Confira o texto antes de salvar." footer={<><Button onClick={() => setDraft(null)}>Cancelar</Button><Button variant="primary" disabled={!draft?.content.trim()} loading={store.isPending} onClick={() => store.mutate(undefined, { onSuccess: () => setDraft(null) })}>Salvar transcrição</Button></>}><textarea aria-label="Texto da transcrição" className="field min-h-[45vh]" value={draft?.content ?? ""} onChange={(e) => setDraft({ ...draft!, content: e.target.value })} /></Modal></Card>;
}
export const Timeline = ({ items, onDelete }: { items: any[]; onDelete?: (e: any) => void }) => <ol className="relative ml-6 border-l pb-2">{items.map((e) => { const k = D.EVENT_KIND.find((x) => x.value === e.kind); return <li key={e.id} className="relative pr-4 pb-5 pl-6"><span aria-hidden className="absolute top-1.5 -left-[5px] size-2.5 rounded-full border-2 border-panel bg-gold" /><div className="flex items-start gap-3"><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><Badge tone={k?.tone}>{k?.label}</Badge><span className="text-sm font-medium">{e.title}</span></div>{e.description && <p className="mt-1 text-sm whitespace-pre-line text-muted">{e.description}</p>}<p className="mt-1 text-xs text-muted">{datetime(e.occurred_at)}{e.author && ` · ${e.author}`}</p></div>{onDelete && e.source === "manual" && <Button variant="ghost" size="icon" aria-label={`Excluir registro ${e.title}`} onClick={() => onDelete(e)}><Trash2 /></Button>}</div></li>; })}</ol>;
export function Logo({ c, size = "size-9" }: { c: any; size?: string }) { return c.logo_document_id ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={`/api/logo/${c.logo_document_id}`} alt="" className={`${size} shrink-0 rounded-lg border bg-white object-contain`} /> : <span aria-hidden className={`${size} grid shrink-0 place-items-center rounded-lg bg-raised text-sm font-semibold text-muted`}>{c.trade_name.slice(0, 2).toUpperCase()}</span>; }
