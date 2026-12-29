"use client";
import * as Dialog from "@radix-ui/react-dialog";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { Slot } from "@radix-ui/react-slot";
import * as TabsP from "@radix-ui/react-tabs";
import * as Tip from "@radix-ui/react-tooltip";
import * as Pop from "@radix-ui/react-popover";
import { AlertTriangle, Loader2, X } from "lucide-react";
import { createContext, useContext, useState, type ComponentProps, type ReactNode } from "react";
import { label as lab, type Option, type Tone } from "@/lib/domain";
import { cn } from "@/lib/utils";

export function Button({ variant = "secondary", size = "md", asChild, loading, className, children, disabled, ...p }: ComponentProps<"button"> & { variant?: "primary" | "secondary" | "ghost" | "danger"; size?: "sm" | "md" | "icon"; asChild?: boolean; loading?: boolean }) {
  const C = asChild ? Slot : "button";
  return <C type={asChild ? undefined : "button"} disabled={disabled || loading} className={cn("inline-flex shrink-0 items-center justify-center gap-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors disabled:opacity-50 disabled:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
    { primary: "bg-gold text-on-gold hover:brightness-110", secondary: "border bg-panel hover:bg-raised", ghost: "text-muted hover:bg-raised hover:text-ink", danger: "border border-bad/40 text-bad hover:bg-bad/10" }[variant],
    { sm: "h-8 px-3", md: "h-10 px-4", icon: "size-9" }[size], className)} {...p}>{asChild ? children : <>{loading && <Loader2 className="animate-spin" />}{children}</>}</C>;
}
export const Card = ({ className, ...p }: ComponentProps<"section">) => <section className={cn("rounded-xl border bg-panel", className)} {...p} />;
export const CardHead = ({ title, hint, children }: { title: ReactNode; hint?: ReactNode; children?: ReactNode }) => <header className="flex flex-wrap items-start justify-between gap-3 px-5 pt-4 pb-3"><div className="min-w-0"><h2 className="font-semibold">{title}</h2>{hint && <p className="mt-0.5 text-sm text-muted">{hint}</p>}</div>{children && <div className="flex flex-wrap gap-2">{children}</div>}</header>;

const tones: Record<Tone, string> = { green: "text-ok bg-ok/10", red: "text-bad bg-bad/10", amber: "text-warn bg-warn/10", gold: "text-gold-ink bg-gold/15", gray: "text-muted bg-raised", blue: "text-info bg-info/10" };
export const Badge = ({ tone = "gray", className, children }: { tone?: Tone; className?: string; children: ReactNode }) => <span className={cn("inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap", tones[tone], className)}>{children}</span>;
export const Status = ({ options, value }: { options: Option[]; value?: string | null }) => (value ? <Badge tone={options.find((o) => o.value === value)?.tone}><span aria-hidden className="size-1.5 rounded-full bg-current" />{lab(options, value)}</Badge> : <span className="text-muted">—</span>);

export const Skeleton = ({ className }: { className?: string }) => <div aria-hidden className={cn("animate-pulse rounded-lg bg-raised", className)} />;
export const Loading = ({ rows = 5 }: { rows?: number }) => <div role="status" aria-label="Carregando" className="space-y-3 p-5">{Array.from({ length: rows }, (_, i) => <Skeleton key={i} className="h-9" />)}</div>;
export const Empty = ({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) => <div className="flex flex-col items-center px-6 py-12 text-center"><p className="font-medium">{title}</p>{children && <p className="mt-1 max-w-md text-sm text-balance text-muted">{children}</p>}{action && <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div>}</div>;
export const Failure = ({ error, retry }: { error: Error; retry?: () => void }) => <div role="alert" className="flex flex-col items-center px-6 py-12 text-center"><AlertTriangle className="mb-3 size-6 text-bad" /><p className="font-medium">Não foi possível carregar</p><p className="mt-1 text-sm text-muted">{error.message}</p>{retry && <Button className="mt-5" onClick={retry}>Tentar novamente</Button>}</div>;
export function Await<T>({ q, children, rows }: { q: { data?: T; error: Error | null; isPending: boolean; refetch: () => unknown }; children: (d: T) => ReactNode; rows?: number }) {
  if (q.data !== undefined) return <>{children(q.data)}</>;
  return q.error ? <Failure error={q.error} retry={() => q.refetch()} /> : <Loading rows={rows} />;
}

export function Modal({ open, onClose, title, description, children, footer, side, wide }: { open: boolean; onClose: () => void; title: ReactNode; description?: ReactNode; children?: ReactNode; footer?: ReactNode; side?: boolean; wide?: boolean }) {
  return <Dialog.Root open={open} onOpenChange={(o) => !o && onClose()}><Dialog.Portal>
    <Dialog.Overlay className="anim-fade fixed inset-0 z-40 bg-black/60" />
    <Dialog.Content {...(!description && { "aria-describedby": undefined })} className={cn("fixed z-50 flex flex-col border bg-panel shadow-2xl focus:outline-none", side ? "anim-slide inset-y-0 right-0 w-full max-w-xl border-y-0 border-r-0" : "anim-fade top-1/2 left-1/2 max-h-[90dvh] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-xl", wide && (side ? "max-w-2xl" : "max-w-2xl"))}>
      <header className="flex items-start justify-between gap-4 border-b px-5 py-4"><div className="min-w-0"><Dialog.Title className="font-semibold">{title}</Dialog.Title>{description && <Dialog.Description className="mt-1 text-sm text-muted">{description}</Dialog.Description>}</div><Dialog.Close asChild><Button variant="ghost" size="icon" aria-label="Fechar" className="-mt-1 -mr-2"><X /></Button></Dialog.Close></header>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">{children}</div>
      {footer && <footer className="flex flex-wrap justify-end gap-2 border-t px-5 py-3">{footer}</footer>}
    </Dialog.Content>
  </Dialog.Portal></Dialog.Root>;
}

type Ask = { title: string; body?: ReactNode; action?: string; danger?: boolean; typed?: string; run: () => Promise<unknown> | void; alt?: { label: string; run: () => Promise<unknown> | void } };
const ConfirmCtx = createContext<(a: Ask) => void>(() => {});
export const useConfirm = () => useContext(ConfirmCtx);
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [ask, setAsk] = useState<Ask | null>(null); const [busy, setBusy] = useState(false); const [typed, setTyped] = useState("");
  const close = () => { if (!busy) { setAsk(null); setTyped(""); } };
  const go = async (run = ask!.run) => { setBusy(true); try { await run(); setAsk(null); setTyped(""); } catch { /* o aviso já foi exibido */ } finally { setBusy(false); } };
  return <ConfirmCtx.Provider value={setAsk}>{children}
    <Modal open={!!ask} onClose={close} title={ask?.title} footer={<><Button onClick={close} disabled={busy}>Voltar</Button>{ask?.alt && <Button disabled={busy} onClick={() => go(ask.alt!.run)}>{ask.alt.label}</Button>}<Button variant={ask?.danger === false ? "primary" : "danger"} loading={busy} disabled={!!ask?.typed && typed.trim() !== ask.typed} onClick={() => go()}>{ask?.action ?? "Excluir"}</Button></>}>
      <div className="text-sm text-muted">{ask?.body ?? "Esta ação não pode ser desfeita."}</div>
      {ask?.typed && <label className="mt-4 block text-sm">Digite <b>{ask.typed}</b> para confirmar<input className="field mt-1.5" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" /></label>}
    </Modal></ConfirmCtx.Provider>;
}

export const Hint = ({ children, text }: { children: ReactNode; text: ReactNode }) => <Tip.Root><Tip.Trigger asChild>{children}</Tip.Trigger><Tip.Portal><Tip.Content sideOffset={6} collisionPadding={12} className="anim-fade z-[60] max-w-72 rounded-lg border bg-raised px-3 py-2 text-xs leading-relaxed text-ink shadow-xl">{text}</Tip.Content></Tip.Portal></Tip.Root>;
export function Dropdown({ trigger, children, align = "end" }: { trigger: ReactNode; children: ReactNode; align?: "start" | "end" }) {
  return <Menu.Root><Menu.Trigger asChild>{trigger}</Menu.Trigger><Menu.Portal><Menu.Content align={align} sideOffset={6} collisionPadding={8} className="anim-fade z-[60] max-h-[70dvh] min-w-48 overflow-y-auto rounded-lg border bg-panel p-1 shadow-xl">{children}</Menu.Content></Menu.Portal></Menu.Root>;
}
export const Item = ({ danger, className, ...p }: ComponentProps<typeof Menu.Item> & { danger?: boolean }) => <Menu.Item className={cn("flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-sm outline-none data-[highlighted]:bg-raised [&_svg]:size-4", danger && "text-bad", className)} {...p} />;
export const CheckItem = ({ children, ...p }: ComponentProps<typeof Menu.CheckboxItem>) => <Menu.CheckboxItem onSelect={(e) => e.preventDefault()} className="flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-sm outline-none data-[highlighted]:bg-raised" {...p}><span aria-hidden className="grid size-4 place-items-center rounded border text-[10px] text-gold-ink"><Menu.ItemIndicator>✓</Menu.ItemIndicator></span>{children}</Menu.CheckboxItem>;
export const MenuLine = () => <Menu.Separator className="my-1 h-px bg-line" />;
export function Popover({ trigger, children }: { trigger: ReactNode; children: ReactNode }) {
  return <Pop.Root><Pop.Trigger asChild>{trigger}</Pop.Trigger><Pop.Portal><Pop.Content sideOffset={6} collisionPadding={12} align="end" className="anim-fade z-[60] w-72 rounded-xl border bg-panel p-4 shadow-xl">{children}</Pop.Content></Pop.Portal></Pop.Root>;
}
export function Tabs({ value, onChange, items, children }: { value: string; onChange: (v: string) => void; items: { value: string; label: string; count?: number }[]; children: ReactNode }) {
  return <TabsP.Root value={value} onValueChange={onChange}><div className="-mx-4 mb-5 overflow-x-auto px-4 sm:mx-0 sm:px-0"><TabsP.List className="flex min-w-max gap-1 border-b" aria-label="Seções">{items.map((t) => <TabsP.Trigger key={t.value} value={t.value} className="flex items-center gap-1.5 border-b-2 focus-visible:-outline-offset-2 border-transparent px-3 py-2.5 text-sm whitespace-nowrap text-muted hover:text-ink data-[state=active]:border-gold data-[state=active]:text-ink">{t.label}{!!t.count && <span className="rounded bg-raised px-1.5 text-xs text-muted">{t.count}</span>}</TabsP.Trigger>)}</TabsP.List></div>{children}</TabsP.Root>;
}
export const Tab = (p: ComponentProps<typeof TabsP.Content>) => <TabsP.Content className="focus-visible:outline-offset-8" {...p} />;
export const Page = ({ title, sub, actions, children }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode; children: ReactNode }) => <div className="anim-fade mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8"><div className="mb-6 flex flex-wrap items-start justify-between gap-4"><div className="min-w-0"><h1 className="text-2xl font-semibold tracking-tight">{title}</h1>{sub && <div className="mt-1 text-sm text-muted">{sub}</div>}</div>{actions && <div className="flex flex-wrap gap-2">{actions}</div>}</div>{children}</div>;
export const Facts = ({ items }: { items: [string, ReactNode][] }) => <dl className="grid gap-x-6 gap-y-4 px-5 pb-5 sm:grid-cols-2">{items.map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-xs text-muted">{k}</dt><dd className="mt-0.5 text-sm break-words whitespace-pre-line">{v === null || v === undefined || v === "" ? <span className="text-muted">Não informado</span> : v}</dd></div>)}</dl>;
export const Bar = ({ value, tone = "gold" }: { value: number | null; tone?: "gold" | "ok" }) => <div role="progressbar" aria-valuenow={value ?? 0} aria-valuemin={0} aria-valuemax={100} aria-label="Progresso" className="h-1.5 w-full overflow-hidden rounded-full bg-raised"><div className={cn("h-full rounded-full transition-[width]", tone === "ok" ? "bg-ok" : "bg-gold")} style={{ width: `${value ?? 0}%` }} /></div>;
