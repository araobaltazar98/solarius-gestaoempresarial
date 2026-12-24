"use client";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { FormSheet } from "@/components/form";
import { useSession } from "@/components/session";
import { Await, Badge, Button, Card, CardHead, Empty, Page } from "@/components/ui";
import { step as stepFields } from "@/features/fields";
import { RowMenu, useDelete } from "@/features/shared";
import { save, useList } from "@/lib/api";
import * as D from "@/lib/domain";
import { cn } from "@/lib/utils";
export default function Templates() {
  const { can } = useSession(); const w = can("onboarding.write"); const q = useList("onboarding_templates"); const [sel, setSel] = useState<string>(); const [form, setForm] = useState<any>(null); const cur = q.data?.find((t) => t.id === sel) ?? q.data?.[0]; const del = useDelete();
  return <Page title="Modelos de onboarding" sub="Alterar um modelo não muda onboardings já iniciados." actions={w && <Button variant="primary" onClick={() => setForm({ is_active: true })}><Plus />Novo modelo</Button>}>
    <Await q={q}>{(l) => (!l.length ? <Card><Empty title="Nenhum modelo" /></Card> : <div className="grid items-start gap-5 lg:grid-cols-[18rem_1fr]"><Card className="p-2"><ul>{l.map((t) => <li key={t.id}><button aria-current={t.id === cur.id} onClick={() => setSel(t.id)} className={cn("w-full rounded-lg px-3 py-2.5 text-left text-sm hover:bg-raised", t.id === cur.id && "bg-raised")}><span className="block">{t.name}</span><span className="text-xs text-muted">{t.steps} tarefas{!t.is_active && ", inativo"}</span></button></li>)}</ul></Card>
      <Steps key={cur.id} t={cur} w={w} onEdit={() => setForm(cur)} onDelete={() => del("onboarding_templates", cur.id, `Excluir “${cur.name}”?`, () => setSel(undefined), "Onboardings já iniciados não são afetados.")} /></div>)}</Await>
    <FormSheet key={form?.id} open={!!form} onClose={() => setForm(null)} title={form?.id ? "Editar modelo" : "Novo modelo"} fields={[{ name: "name", label: "Nome", required: true }, { name: "description", label: "Descrição", type: "textarea" }, { name: "is_active", label: "Disponível para novos onboardings", type: "check" }]} schema={D.schemas.onboarding_templates} initial={form} onSave={async (v) => { const r = await save("onboarding_templates", form?.id, v); setSel(r.id); }} /></Page>;
}
function Steps({ t, w, onEdit, onDelete }: any) {
  const q = useList("onboarding_steps", { template_id: t.id }); const [form, setForm] = useState<any>(null); const del = useDelete();
  return <Card><CardHead title={t.name} hint={t.description}>{w && <><Button variant="ghost" size="icon" aria-label="Excluir modelo" onClick={onDelete}><Trash2 /></Button><Button onClick={onEdit}><Pencil />Editar</Button><Button onClick={() => setForm({ responsibility: "agencia", priority: "media", due_offset_days: 7 })}><Plus />Nova tarefa</Button></>}</CardHead>
    <Await q={q}>{(l) => { const stages = [...new Set(l.map((s) => s.stage))]; return <>{!l.length ? <Empty title="Modelo sem tarefas">Adicione ao menos uma para poder usá-lo.</Empty> : stages.map((g) => <section key={g} className="border-t"><h3 className="px-5 pt-4 pb-1 text-sm font-semibold">{g}</h3><ul>{l.filter((s) => s.stage === g).map((s) => <li key={s.id} className="flex items-center gap-3 py-1.5 pr-3 pl-5 text-sm"><span className="min-w-0 flex-1 truncate">{s.title}</span><Badge tone={s.responsibility === "cliente" ? "blue" : "gray"}>{D.label(D.RESPONSIBILITY, s.responsibility)}</Badge><span className="w-16 text-right text-xs text-muted">dia {s.due_offset_days}</span>{w && <RowMenu name={s.title} onEdit={() => setForm(s)} onDelete={() => del("onboarding_steps", s.id, `Excluir “${s.title}”?`)} />}</li>)}</ul></section>)}
      <FormSheet key={form?.id} open={!!form} onClose={() => setForm(null)} title={form?.id ? "Editar tarefa do modelo" : "Nova tarefa do modelo"} fields={stepFields.map((f) => (f.name === "stage" ? { ...f, list: stages } : f))} schema={D.schemas.onboarding_steps} initial={form} fixed={form?.id ? undefined : { template_id: t.id, position: l.length + 1 }} onSave={(v) => save("onboarding_steps", form?.id, { ...v, stage_position: l.find((s) => s.stage === v.stage)?.stage_position ?? Math.max(0, ...l.map((s) => s.stage_position)) + 1 })} /></>; }}</Await></Card>;
}
