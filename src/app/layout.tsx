import "./globals.css";
import { GeistSans } from "geist/font/sans";
import type { Metadata, Viewport } from "next";
import { Providers } from "@/components/providers";

export const metadata: Metadata = { title: { default: "Arão Baltazar", template: "%s · Arão Baltazar" }, description: "Gestão e acompanhamento de clientes", robots: { index: false } };
export const viewport: Viewport = { themeColor: "#0B0B0D", width: "device-width", initialScale: 1 };
export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="pt-BR" suppressHydrationWarning className={GeistSans.variable}><body><Providers>{children}</Providers></body></html>;
}
