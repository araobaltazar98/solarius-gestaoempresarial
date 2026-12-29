"use client";
import { Command } from "cmdk";
import * as Dialog from "@radix-ui/react-dialog";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, Bell, BellRing, Bot, Building2, CalendarCheck, CalendarDays, CircleDollarSign, Clock, FolderKanban, Gauge, Handshake, HeartPulse, KanbanSquare, ListTodo, Plug, Receipt, ScrollText, ShieldCheck, TrendingUp, Workflow, Check, ChevronsUpDown, ClipboardCheck, FileText, FolderOpen, History, LayoutDashboard, LogOut, Menu, Moon, PanelLeft, Plus, Search, Settings, Sun, Tags, User, UserCog, Users, type LucideIcon } from "lucide-react";
import { useTheme } from "next-themes";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { api, currentOrg, openDocument, rpc, useAct } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { cn, date } from "@/lib/utils";
import { Mark } from "./brand";
import { SessionProvider, useSession } from "./session";
import { Badge, Button, ConfirmProvider, Dropdown, Hint, Item, MenuLine, Modal, Popover, useConfirm } from "./ui";

type Nav = { href: string; label: string; icon: LucideIcon; perm?: string; key?: string };
// O essencial fica sempre à vista. O resto só aparece com "ferramentas avançadas" ligado em Configurações.
const MAIN: Nav[] = [
  { href: "/", label: "Início", icon: LayoutDashboard, perm: "clients.read", key: "i" }, { href: "/vendas", label: "Vendas", icon: Handshake, perm: "pipeline.read", key: "v" }, { href: "/clientes", label: "Clientes", icon: Users, perm: "clients.read", key: "c" },
  { href: "/agenda", label: "Agenda", icon: CalendarCheck, perm: "clients.read", key: "g" }, { href: "/performance", label: "Resultados", icon: TrendingUp, perm: "performance.read", key: "r" }, { href: "/financeiro", label: "Financeiro", icon: CircleDollarSign, perm: "finance.read", key: "f" },
];
const SYSTEM: Nav[] = [{ href: "/integracoes", label: "Integrações", icon: Plug, perm: "integrations.manage" }, { href: "/equipe", label: "Equipe", icon: UserCog, perm: "settings.manage" }, { href: "/configuracoes", label: "Configurações", icon: Settings, perm: "settings.manage" }];
const EXTRA: { group: string; items: Nav[] }[] = [
  { group: "Gestão", items: [{ href: "/indicadores", label: "Indicadores", icon: BarChart3, perm: "clients.read" }, { href: "/alertas", label: "Alertas", icon: BellRing, perm: "clients.read" }, { href: "/contratos", label: "Contratos", icon: FileText, perm: "contracts.read" }, { href: "/servicos", label: "Serviços", icon: Tags, perm: "services.read" }, { href: "/reunioes", label: "Reuniões", icon: CalendarDays, perm: "meetings.read" }, { href: "/documentos", label: "Documentos", icon: FolderOpen, perm: "documents.read" }, { href: "/onboarding", label: "Onboarding interno", icon: ClipboardCheck, perm: "onboarding.read" }, { href: "/sucesso", label: "Saúde dos clientes", icon: HeartPulse, perm: "success.read" }, { href: "/pipeline", label: "Funil detalhado", icon: KanbanSquare, perm: "pipeline.read" }] },
  { group: "Operação", items: [{ href: "/tarefas", label: "Tarefas", icon: ListTodo, perm: "tasks.read" }, { href: "/projetos", label: "Projetos", icon: FolderKanban, perm: "tasks.read" }, { href: "/horas", label: "Horas", icon: Clock, perm: "tasks.read" }, { href: "/capacidade", label: "Capacidade", icon: Gauge, perm: "tasks.read" }, { href: "/dre", label: "DRE", icon: Receipt, perm: "finance.read" }, { href: "/rentabilidade", label: "Rentabilidade", icon: BarChart3, perm: "finance.read" }] },
  { group: "Sistema", items: [{ href: "/ia", label: "Assistente de IA", icon: Bot, perm: "ai.use" }, { href: "/relatorios", label: "Relatórios", icon: ScrollText, perm: "clients.read" }, { href: "/automacoes", label: "Automações", icon: Workflow, perm: "automations.manage" }, { href: "/historico", label: "Histórico", icon: History, perm: "audit.read" }, { href: "/admin", label: "Administração", icon: ShieldCheck, perm: "platform" }] },
];
export function Shell({ children }: { children: ReactNode }) { return <ConfirmProvider><SessionProvider none={<NoOrg />}><Frame>{children}</Frame></SessionProvider></ConfirmProvider>; }

const signOut = async () => { await authClient.signOut(); location.href = "/login"; };
const NoOrg = () => <main className="grid min-h-dvh place-items-center p-6 text-center"><div><h1 className="text-lg font-semibold">Sem acesso a nenhuma empresa</h1><p className="mt-1 text-sm text-muted">Peça a um administrador para liberar seu acesso.</p><Button className="mt-5" onClick={signOut}><LogOut />Sair</Button></div></main>;

function Frame({ children }: { children: ReactNode }) {
  const { can, org, platformAdmin } = useSession(); const external = org.role_key === "cliente_externo"; const path = usePathname(); const router = useRouter();
  const [small, setSmall] = useState(false); const [drawer, setDrawer] = useState(false); const [palette, setPalette] = useState(false);
  useEffect(() => { try { setSmall(localStorage.getItem("solarius.menu") === "1"); } catch { /* sem armazenamento */ } }, []);
  const toggle = () => { setSmall(!small); try { localStorage.setItem("solarius.menu", small ? "0" : "1"); } catch { /* idem */ } };
  useEffect(() => setDrawer(false), [path]);
  useEffect(() => { if (external && !["/portal", "/conta"].includes(path)) router.replace("/portal"); }, [external, path, router]);
  const NAV = [{ group: "", items: MAIN }, ...(org.settings.advanced ? EXTRA : []), { group: "", items: SYSTEM }]; const groups = NAV.map((g) => ({ ...g, items: external ? [] : g.items.filter((i) => (i.perm === "platform" ? platformAdmin : !i.perm || can(i.perm))) })).filter((g) => g.items.length);
  const items = groups.flatMap((g) => g.items);
  const g = useRef(0);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette((p) => !p); return; }
      const el = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey || el.closest?.("input,textarea,select,[role=dialog],[role=menu],[contenteditable]")) return;
      if (e.key === "/") { e.preventDefault(); setPalette(true); }
      else if (e.key === "g") g.current = Date.now();
      else if (Date.now() - g.current < 1200) { const t = items.find((i) => i.key === e.key); g.current = 0; if (t) router.push(t.href); }
    };
    addEventListener("keydown", on); return () => removeEventListener("keydown", on);
  });
  const menu = (mini: boolean) => <nav aria-label="Principal" className="flex-1 space-y-5 overflow-y-auto px-3 py-3">{groups.map((gr, gi) => <div key={gi}>{!mini && gr.group && <p className="mb-1 px-2.5 text-xs text-muted">{gr.group}</p>}<ul className="space-y-0.5">{gr.items.map((i) => {
    const on = i.href === "/" ? path === "/" : (path === i.href || path.startsWith(i.href + "/"));
    const link = <Link href={i.href} aria-current={on ? "page" : undefined} aria-label={mini ? i.label : undefined} className={cn("flex h-9 items-center gap-3 rounded-lg px-2.5 text-sm text-muted hover:bg-raised hover:text-ink", on && "bg-raised font-medium text-ink", mini && "justify-center px-0")}><i.icon className={cn("size-4 shrink-0", on && "text-gold-ink")} />{!mini && i.label}</Link>;
    return <li key={i.href}>{mini ? <Hint text={i.label}>{link}</Hint> : link}</li>;
  })}</ul></div>)}</nav>;
  const brand = (mini: boolean) => <Link href="/" className={cn("flex h-14 shrink-0 items-center gap-2.5 px-5", mini && "justify-center px-0")}><Mark className="size-6" />{!mini && <span className="truncate font-semibold tracking-tight">{org.settings.brand?.name || "Arão Baltazar"}</span>}</Link>;
  return <div className="flex min-h-dvh">
    <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-gold focus:px-3 focus:py-2 focus:text-on-gold">Ir para o conteúdo</a>
    {!external && <aside className={cn("sticky top-0 hidden h-dvh shrink-0 flex-col border-r bg-panel transition-[width] lg:flex", small ? "w-16" : "w-60")}>{brand(small)}{menu(small)}<div className="border-t p-3"><OrgSwitch mini={small} /></div></aside>}
    <Dialog.Root open={drawer} onOpenChange={setDrawer}><Dialog.Portal><Dialog.Overlay className="fixed inset-0 z-40 bg-black/60" /><Dialog.Content aria-describedby={undefined} className="fixed inset-y-0 left-0 z-50 flex w-72 flex-col border-r bg-panel"><Dialog.Title className="sr-only">Menu</Dialog.Title>{brand(false)}{menu(false)}<div className="border-t p-3"><OrgSwitch /></div></Dialog.Content></Dialog.Portal></Dialog.Root>
    <div className="flex min-w-0 flex-1 flex-col">
      <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-bg/90 px-3 backdrop-blur sm:px-4">
        {external ? <span className="flex-1 truncate font-semibold">{org.settings.brand?.name || org.name}</span> : <><Button variant="ghost" size="icon" className="lg:hidden" aria-label="Abrir menu" onClick={() => setDrawer(true)}><Menu /></Button>
        <Button variant="ghost" size="icon" className="hidden lg:inline-flex" aria-label={small ? "Expandir menu" : "Recolher menu"} onClick={toggle}><PanelLeft /></Button>
        <button onClick={() => setPalette(true)} className="flex h-9 w-full max-w-sm min-w-0 items-center gap-2 rounded-lg border bg-panel px-3 text-sm text-muted hover:border-muted/50"><Search className="size-4" /><span className="flex-1 truncate text-left">Buscar cliente…</span><kbd className="hidden text-xs sm:block">⌘K</kbd></button></>}
        <div className="ml-auto flex shrink-0 items-center gap-1">{!external && <Notifications />}<ThemeButton /><UserMenu /></div>
      </header>
      {org.is_demo && <p className="no-print border-b bg-gold/10 px-4 py-2 text-center text-sm text-gold-ink">Ambiente de demonstração: todos os dados são fictícios.</p>}
      {org.test_clients > 0 && !external && <TestBar />}
      {org.subscription && !external && (org.subscription.status !== "ativa" || null) && <p className="border-b bg-warn/10 px-4 py-2 text-center text-sm text-warn">{org.subscription.status === "teste" ? `Teste gratuito até ${date(org.subscription.trial_ends_on)}. Depois disso, a empresa fica somente leitura.` : "Assinatura inativa: você pode consultar tudo, mas não alterar."}</p>}
      <main id="conteudo" className="flex-1">{external && !["/portal", "/conta"].includes(path) ? null : children}</main>
    </div>
    {!external && <Palette open={palette} setOpen={setPalette} items={items} />}
  </div>;
}
function TestBar() { const { owner, org } = useSession(); const confirm = useConfirm(); const rm = useAct(() => rpc("delete_test_clients"), "Clientes de teste removidos."); return <p className="no-print flex flex-wrap items-center justify-center gap-x-3 border-b bg-gold/10 px-4 py-2 text-sm text-gold-ink"><span>{org.test_clients === 1 ? "Há 1 cliente de teste" : `Há ${org.test_clients} clientes de teste`} nos indicadores.{org.test_clients === 4 && " Só com eles, o MRR deve ser R$ 7.000,00."}</span>{owner && <button className="font-medium underline" onClick={() => confirm({ title: "Remover os clientes de teste?", body: "Apaga só os clientes marcados como teste, com contratos e lançamentos. Os seus não são afetados.", action: "Remover", run: () => rm.mutateAsync(undefined) })}>Remover</button>}</p>; }
function Notifications() {
  const q = useQuery<any[]>({ queryKey: [currentOrg(), "notifications"], queryFn: () => api("/r/notifications?limit=30"), refetchInterval: 60_000 }); const router = useRouter(); const read = useAct((id: string | null) => rpc("read_notifications", { id })); const n = q.data?.filter((x) => !x.read_at).length ?? 0;
  return <Popover trigger={<Button variant="ghost" size="icon" aria-label={n ? `Notificações: ${n} não lidas` : "Notificações"} className="relative"><Bell />{n > 0 && <span className="absolute top-1 right-1 grid min-w-4 place-items-center rounded-full bg-gold px-1 text-[10px] font-semibold text-on-gold">{n}</span>}</Button>}><div className="-m-4 max-h-96 overflow-y-auto"><div className="flex items-center justify-between border-b px-4 py-2.5 text-sm font-semibold">Notificações{n > 0 && <button className="text-xs font-normal text-gold-ink hover:underline" onClick={() => read.mutate(null)}>Marcar todas como lidas</button>}</div>{q.data?.length ? <ul className="divide-y text-sm">{q.data.map((x) => <li key={x.id}><button className={cn("w-full px-4 py-2.5 text-left hover:bg-raised", x.read_at && "text-muted")} onClick={() => { if (!x.read_at) read.mutate(x.id); if (x.link) router.push(x.link); }}><span className="block font-medium">{x.title}</span><span className="block truncate text-xs text-muted">{x.body}</span></button></li>)}</ul> : <p className="p-6 text-center text-sm text-muted">Nenhuma notificação.</p>}</div></Popover>;
}
function ThemeButton() { const { resolvedTheme, setTheme } = useTheme(); const [m, setM] = useState(false); useEffect(() => setM(true), []); const dark = !m || resolvedTheme === "dark"; return <Button variant="ghost" size="icon" aria-label={dark ? "Usar tema claro" : "Usar tema escuro"} onClick={() => setTheme(dark ? "light" : "dark")}>{dark ? <Sun /> : <Moon />}</Button>; }
function UserMenu() {
  const { user, org } = useSession(); const router = useRouter();
  return <Dropdown trigger={<button aria-label="Menu do usuário" className="grid size-8 place-items-center rounded-full bg-gold/20 text-xs font-semibold text-gold-ink">{user.name.split(" ").map((x) => x[0]).slice(0, 2).join("").toUpperCase()}</button>}><div className="px-2.5 py-2 text-sm"><p className="font-medium">{user.name}</p><p className="text-xs text-muted">{user.email}</p><p className="mt-1 text-xs text-muted">{org.role_name}</p></div><MenuLine /><Item onSelect={() => router.push("/conta")}><User />Minha conta e segurança</Item><Item onSelect={signOut}><LogOut />Sair</Item></Dropdown>;
}
function OrgSwitch({ mini }: { mini?: boolean }) {
  const { org, orgs, switchOrg } = useSession(); const [open, setOpen] = useState(false); const [name, setName] = useState("");
  const add = useAct(() => rpc("create_organization", { name }), "Empresa criada.");
  return <><Dropdown align="start" trigger={<button aria-label={`Empresa: ${org.name}. Trocar`} className={cn("flex w-full items-center gap-2.5 rounded-lg p-2 text-left text-sm hover:bg-raised", mini && "justify-center")}><Building2 className="size-4 shrink-0 text-muted" />{!mini && <><span className="min-w-0 flex-1 truncate">{org.name}</span><ChevronsUpDown className="size-4 text-muted" /></>}</button>}>
    {orgs.map((o) => <Item key={o.id} onSelect={() => o.id !== org.id && switchOrg(o.id)}><span className="flex-1">{o.name}</span>{o.id === org.id && <Check className="text-gold-ink" />}</Item>)}
    {orgs.some((o) => o.role_key === "proprietario") && <><MenuLine /><Item onSelect={() => { setName(""); setOpen(true); }}><Plus />Nova empresa</Item></>}
  </Dropdown><Modal open={open} onClose={() => setOpen(false)} title="Nova empresa" description="Cada empresa tem clientes, equipe e dados totalmente separados." footer={<Button variant="primary" disabled={name.trim().length < 2} loading={add.isPending} onClick={() => add.mutate(undefined, { onSuccess: (r) => { setOpen(false); switchOrg(r.id); } })}>Criar empresa</Button>}><label className="text-sm font-medium">Nome<input autoFocus className="field mt-1.5" value={name} onChange={(e) => setName(e.target.value)} /></label></Modal></>;
}
const KIND: Record<string, [string, (r: any) => string | null]> = { cliente: ["Cliente", (r) => `/clientes/${r.id}`], contato: ["Contato", (r) => `/clientes/${r.client_id}?aba=info`], contrato: ["Contrato", (r) => `/contratos/${r.id}`], reuniao: ["Reunião", (r) => `/reunioes/${r.id}`], servico: ["Serviço", () => "/servicos"], documento: ["Documento", () => null] };
function Palette({ open, setOpen, items }: { open: boolean; setOpen: (v: boolean) => void; items: Nav[] }) {
  const router = useRouter(); const [q, setQ] = useState(""); const [term, setTerm] = useState("");
  useEffect(() => { const t = setTimeout(() => setTerm(q.trim()), 200); return () => clearTimeout(t); }, [q]);
  useEffect(() => { if (!open) setQ(""); }, [open]);
  const res = useQuery({ queryKey: [currentOrg(), "search", term], queryFn: () => rpc<any[]>("search", { q: term }), enabled: open && term.length > 1 });
  const go = (href: string) => { setOpen(false); router.push(href); };
  const nav = items.filter((i) => i.label.toLowerCase().includes(q.toLowerCase()));
  const it = "flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-sm data-[selected=true]:bg-raised";
  return <Dialog.Root open={open} onOpenChange={setOpen}><Dialog.Portal><Dialog.Overlay className="anim-fade fixed inset-0 z-40 bg-black/60" /><Dialog.Content aria-describedby={undefined} className="anim-fade fixed top-[12vh] left-1/2 z-50 w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-xl border bg-panel shadow-2xl"><Dialog.Title className="sr-only">Busca global</Dialog.Title>
    <Command shouldFilter={false} label="Busca global"><div className="flex items-center gap-3 border-b px-4"><Search className="size-4 text-muted" /><Command.Input value={q} onValueChange={setQ} placeholder="Buscar em toda a empresa" className="h-12 flex-1 bg-transparent text-sm outline-none" /></div>
      <Command.List className="max-h-[55vh] overflow-y-auto p-2">
        {term.length > 1 && res.isPending && <p className="px-3 py-3 text-sm text-muted">Buscando…</p>}
        {res.error && <p className="px-3 py-3 text-sm text-bad">{res.error.message}</p>}
        {term.length > 1 && res.data && !res.data.length && !nav.length && <p className="px-3 py-8 text-center text-sm text-muted">Nada encontrado para “{term}”.</p>}
        {term.length > 1 && res.data?.map((r) => <Command.Item key={r.kind + r.id} value={r.kind + r.id} onSelect={() => { const h = KIND[r.kind][1](r); if (h) go(h); else { setOpen(false); openDocument(r.id); } }} className={it}><span className="min-w-0 flex-1"><span className="block truncate">{r.title}</span>{r.subtitle && <span className="block truncate text-xs text-muted">{r.subtitle}</span>}</span><Badge>{KIND[r.kind][0]}</Badge></Command.Item>)}
        {nav.length > 0 && <Command.Group heading={<span className="block px-3 pt-2 pb-1 text-xs text-muted">Ir para</span>}>{nav.map((i) => <Command.Item key={i.href} value={i.href} onSelect={() => go(i.href)} className={it}><i.icon className="size-4 text-muted" /><span className="flex-1">{i.label}</span>{i.key && <kbd className="text-xs text-muted">g {i.key}</kbd>}</Command.Item>)}</Command.Group>}
      </Command.List></Command></Dialog.Content></Dialog.Portal></Dialog.Root>;
}
