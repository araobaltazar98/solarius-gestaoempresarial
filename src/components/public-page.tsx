import Link from "next/link";
import { Mark } from "./brand";
export const CONTACT = "araobaltazar98@gmail.com";
const nav = "inline-flex min-h-11 items-center text-muted hover:text-ink";
/** Moldura das páginas institucionais, abertas sem login. */
export const PublicPage = ({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) => <div className="mx-auto flex min-h-dvh max-w-2xl flex-col px-5">
  <header className="flex items-center justify-between gap-4 py-4"><Link href="/sobre" className="flex min-h-11 items-center gap-2.5"><Mark /><span className="font-semibold tracking-tight">Arão Baltazar</span></Link><Link href="/login" className={`text-sm ${nav}`}>Entrar</Link></header>
  <main className="flex-1 py-8"><h1 className="text-3xl font-semibold tracking-tight">{title}</h1><p className="mt-3 text-muted">{sub}</p><div className="mt-10 space-y-9 leading-relaxed">{children}</div></main>
  <footer className="mt-8 flex flex-wrap gap-x-6 border-t py-4 text-sm"><Link href="/sobre" className={nav}>Sobre</Link><Link href="/privacidade" className={nav}>Política de Privacidade</Link><a href={`mailto:${CONTACT}`} className={nav}>Contato</a></footer>
</div>;
export const Block = ({ title, children }: { title: string; children: React.ReactNode }) => <section><h2 className="text-lg font-semibold tracking-tight">{title}</h2><div className="mt-2.5 space-y-3">{children}</div></section>;
export const Items = ({ children }: { children: React.ReactNode }) => <ul className="list-disc space-y-1.5 pl-5 marker:text-gold-ink">{children}</ul>;
