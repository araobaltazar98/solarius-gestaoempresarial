"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import type { Option } from "@/lib/domain";
import { useAct, useList, useTeam, type ApiError } from "@/lib/api";
import { cn, fromLocalInput, toLocalInput } from "@/lib/utils";
import { Button, Modal, useConfirm } from "./ui";

export type Field = {
  name: string; label: string; type?: "text" | "textarea" | "money" | "number" | "percent" | "date" | "month" | "datetime" | "select" | "member" | "client" | "service" | "check" | "email" | "tel" | "platforms";
  options?: Option[]; required?: boolean; half?: boolean; hint?: string; placeholder?: string; section?: string; rows?: number; list?: string[]; /** Ao escolher "Outros", pergunta qual é e salva a resposta no lugar */ other?: string; when?: (v: any) => boolean; empty?: string;
};
const numeric = ["money", "number", "percent"];
const toForm = (f: Field, v: any) => {
  if (f.type === "check") return !!v;
  if (v == null) return f.type === "platforms" ? {} : "";
  if (f.name === "minutes") return `${Math.floor(Number(v) / 60)}:${String(Number(v) % 60).padStart(2, "0")}`;
  if (f.type === "money") return Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2 });
  if (numeric.includes(f.type!)) return String(v).replace(".", ",");
  if (f.type === "datetime") return toLocalInput(v);
  if (f.type === "month") return String(v).slice(0, 7);
  return f.type === "platforms" ? v : String(v);
};

function MemberOptions() { const { data } = useTeam(); return <>{data?.members.filter((m: any) => m.status === "ativo").map((m: any) => <option key={m.user_id} value={m.user_id}>{m.name}</option>)}</>; }
function ClientOptions() { const { data } = useList("clients"); return <>{data?.map((c) => <option key={c.id} value={c.id}>{c.trade_name}</option>)}</>; }
function ServiceOptions() { const { data } = useList("services", { status: "ativo" }); return <>{data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</>; }

/** Formulário em painel lateral: mesma validação (zod) usada no backend. */
export function FormSheet({ open, onClose, title, description, fields, schema, initial, fixed, onSave, success = "Salvo.", submit = "Salvar", children }: {
  open: boolean; onClose: () => void; title: string; description?: ReactNode; fields: Field[]; schema: z.ZodObject<any>; initial?: any; fixed?: Record<string, unknown>;
  onSave: (v: any) => Promise<any>; success?: string; submit?: string; children?: ReactNode;
}) {
  const uid = useId(); const confirm = useConfirm();
  const names = useMemo(() => fields.map((f) => f.name), [fields]);
  const picked = useMemo(() => schema.pick(Object.fromEntries(names.filter((n) => n in schema.shape).map((n) => [n, true])) as any), [schema, names]);
  const defaults = useMemo(() => Object.fromEntries(fields.map((f) => [f.name, toForm(f, initial?.[f.name])])), [fields, initial]);
  const { register, handleSubmit, reset, watch, setError, setValue, formState: { errors, isDirty } } = useForm<any>({
    resolver: async (v, c, o) => zodResolver(picked as any)(Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fields.find((f) => f.name === k)?.type === "datetime" ? fromLocalInput(x as string) : x])), c, o),
    defaultValues: defaults,
  });
  const [extra, setExtra] = useState<Record<string, string>>({}); const isOther = (f: Field) => !!f.other && String(watch(f.name) ?? "").trim().toLowerCase() === "outros";
  useEffect(() => { if (open) { reset(defaults); setExtra({}); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const act = useAct(onSave, success, true);
  const values = watch();
  const close = () => (isDirty && !act.isPending ? confirm({ title: "Descartar alterações?", body: "O que você digitou será perdido.", action: "Descartar", run: () => { reset(defaults); onClose(); } }) : onClose());
  const send = handleSubmit(async (v) => {
    const visible = Object.fromEntries(Object.entries(v).filter(([k]) => { const fs = fields.filter((x) => x.name === k); return !fs.length || fs.some((f) => !f.when || f.when(values)); }));
    for (const f of fields) if (f.name in visible && isOther(f) && extra[f.name]?.trim()) visible[f.name] = extra[f.name].trim();
    try { await act.mutateAsync({ ...visible, ...fixed }); reset(v); onClose(); }
    catch (e) { const er = e as ApiError; Object.entries(er.fields ?? {}).forEach(([k, m]) => names.includes(k) && setError(k, { message: m })); setError("root", { message: er.message }); }
  });
  let section = "";
  return <Modal side open={open} onClose={close} title={title} description={description} footer={<><Button onClick={close}>Cancelar</Button><Button variant="primary" type="submit" form={uid} loading={act.isPending}>{submit}</Button></>}>
    <form id={uid} onSubmit={send} noValidate className="grid grid-cols-2 gap-x-4 gap-y-4">
      {errors.root && <p role="alert" className="col-span-2 rounded-lg bg-bad/10 px-3 py-2 text-sm text-bad">{String(errors.root.message)}</p>}
      {fields.filter((f) => !f.when || f.when(values)).map((f) => {
        const id = `${uid}-${f.name}`; const err = errors[f.name]?.message as string | undefined;
        const head = f.section && f.section !== section ? (section = f.section) : null;
        const common = { id, "aria-invalid": !!err, "aria-describedby": err || f.hint ? id + "-d" : undefined, placeholder: f.placeholder, className: "field", ...(f.type !== "platforms" && register(f.name)) };
        return <div key={f.name} className="contents">
          {head && <h3 className="col-span-2 mt-2 border-t pt-4 text-sm font-semibold first:mt-0 first:border-0 first:pt-0">{head}</h3>}
          <div className={cn("col-span-2 min-w-0", f.half && "sm:col-span-1")}>
            {f.type === "check" ? <label className="flex min-h-10 items-center gap-2.5 text-sm"><input type="checkbox" id={id} {...register(f.name)} className="size-4 accent-[var(--gold)]" />{f.label}</label> : <>
              <label htmlFor={f.type === "platforms" ? undefined : id} className="mb-1.5 block text-sm font-medium">{f.label}{f.required && <span className="text-gold-ink" title="Obrigatório"> *</span>}</label>
              {f.type === "textarea" ? <textarea rows={f.rows ?? 3} {...common} />
                : ["select", "member", "client", "service"].includes(f.type!) ? <SelectSync {...common} value={values[f.name]} ><option value="">{f.empty ?? "Selecione"}</option>{f.type === "member" ? <MemberOptions /> : f.type === "client" ? <ClientOptions /> : f.type === "service" ? <ServiceOptions /> : f.options!.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</SelectSync>
                : f.type === "platforms" ? <div className="grid gap-2 sm:grid-cols-2">{f.options!.map((o) => <label key={o.value} className="flex items-center gap-2 text-sm"><span className="w-24 shrink-0 text-muted">{o.label}</span><input type="number" min={0} step="0.01" className="field" value={values[f.name]?.[o.value] ?? ""} onChange={(e) => { const n = { ...values[f.name] }; if (e.target.value === "") delete n[o.value]; else n[o.value] = Number(e.target.value); setValue(f.name, n, { shouldDirty: true }); }} /></label>)}</div>
                : <><input type={{ date: "date", month: "month", datetime: "datetime-local", email: "email", tel: "tel" }[f.type as string] ?? "text"} inputMode={numeric.includes(f.type!) ? "decimal" : undefined} list={f.list ? id + "-l" : undefined} {...common} placeholder={f.placeholder ?? (f.type === "money" ? "0,00" : undefined)} />{f.list && <datalist id={id + "-l"}>{f.list.map((x) => <option key={x} value={x} />)}</datalist>}</>}
            </>}
            {isOther(f) && <input autoFocus={values[f.name] !== defaults[f.name]} aria-label={f.other} placeholder={f.other} maxLength={80} className="field mt-2" value={extra[f.name] ?? ""} onChange={(e) => setExtra({ ...extra, [f.name]: e.target.value })} />}
            {(err || f.hint) && <p id={id + "-d"} className={cn("mt-1 text-xs", err ? "text-bad" : "text-muted")}>{err ?? f.hint}</p>}
          </div></div>;
      })}
      {children && <div className="col-span-2">{children}</div>}
    </form>
  </Modal>;
}
/** Mantém a seleção quando as opções chegam depois do valor (listas vindas da API). */
function SelectSync({ value, children, ...p }: any) { return <select {...p} value={value ?? ""}>{children}</select>; }
