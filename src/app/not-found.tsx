import Link from "next/link";
export default function NotFound() { return <main className="grid min-h-dvh place-items-center text-center"><div><h1 className="text-xl font-semibold">Página não encontrada</h1><Link href="/" className="mt-3 inline-block text-sm text-gold-ink hover:underline">Ir para o Dashboard</Link></div></main>; }
