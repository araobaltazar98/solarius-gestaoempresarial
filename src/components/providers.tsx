"use client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as Tooltip from "@radix-ui/react-tooltip";
import { usePathname } from "next/navigation";
import { ThemeProvider, useTheme } from "next-themes";
import { useState } from "react";
import { Toaster } from "sonner";

const Toasts = () => { const { resolvedTheme } = useTheme(); return <Toaster theme={resolvedTheme as "dark" | "light"} position="top-center" toastOptions={{ style: { background: "var(--panel)", border: "1px solid var(--line)", color: "var(--ink)" } }} />; };
export function Providers({ children }: { children: React.ReactNode }) {
  const [qc] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 20_000, retry: (n, e: any) => n < 2 && (e?.status ?? 500) >= 500 } } }));
  const path = usePathname(); const light = /^\/((c|pesquisa)\/|(sobre|privacidade)$)/.test(path) ? "light" : undefined; // telas do cliente e institucionais são sempre claras
  return <ThemeProvider forcedTheme={light} attribute="class" defaultTheme="dark" enableSystem={false}><QueryClientProvider client={qc}><Tooltip.Provider delayDuration={200}>{children}<Toasts /></Tooltip.Provider></QueryClientProvider></ThemeProvider>;
}
