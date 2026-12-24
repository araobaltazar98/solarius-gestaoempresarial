import "./globals.css";
import { GeistSans } from "geist/font/sans";
import type { Metadata, Viewport } from "next";
import { Providers } from "@/components/providers";

export const metadata: Metadata = { title: { default: "Solarius OS", template: "%s · Solarius OS" }, description: "Gestão empresarial para assessorias de marketing", robots: { index: false } };
export const viewport: Viewport = { themeColor: "#0B0B0D", width: "device-width", initialScale: 1 };
export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="pt-BR" suppressHydrationWarning className={GeistSans.variable}><body><Providers>{children}</Providers></body></html>;
}
