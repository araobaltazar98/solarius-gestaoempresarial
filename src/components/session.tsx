"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, setApiOrg } from "@/lib/api";
import type { Scheduling } from "@/lib/journey";
import { accentVars } from "@/lib/utils";
import { Failure, Skeleton } from "./ui";

export type Org = { id: string; name: string; is_demo: boolean; settings: { contract_alert_days: number[]; brand?: { name: string; accent: string }; allocation_method?: string; auto_billing?: boolean; transcript_retention_months?: number; health?: Record<string, number>; niche_metrics?: Record<string, string[]>; whatsapp?: string; advanced?: boolean; contract_template?: string; provider?: { name: string; tax_id: string; address: string; city: string; email: string }; scheduling?: Scheduling }; test_clients: number; subscription: { plan_key: string; plan: string; status: string; trial_ends_on: string | null; max_clients: number | null; max_members: number | null } | null; role_key: string; role_name: string; permissions: string[] };
export type Me = { user: { id: string; name: string; email: string; twoFactorEnabled: boolean }; orgs: Org[]; smtp: boolean; platformAdmin: boolean };
type S = Me & { org: Org; can: (p: string) => boolean; owner: boolean; switchOrg: (id: string) => void };
const Ctx = createContext<S | null>(null);
export const useSession = () => useContext(Ctx)!;
const KEY = "solarius.org";
const remember = (id?: string) => { try { if (id) localStorage.setItem(KEY, id); return localStorage.getItem(KEY); } catch { return id ?? null; } };

export function SessionProvider({ children, none }: { children: ReactNode; none: ReactNode }) {
  const q = useQuery<Me>({ queryKey: ["me"], queryFn: () => api("/me"), staleTime: 60_000 });
  const qc = useQueryClient(); const router = useRouter();
  const [sel, setSel] = useState<string | null>(null);
  useEffect(() => setSel(remember()), []);
  const org = q.data?.orgs.find((o) => o.id === sel) ?? q.data?.orgs[0];
  if (org) setApiOrg(org.id);
  const value = useMemo<S | null>(() => q.data && org ? {
    ...q.data, org, can: (p) => org.permissions.includes(p), owner: org.role_key === "proprietario",
    switchOrg: (id) => { remember(id); setApiOrg(id); setSel(id); qc.removeQueries({ predicate: (x) => x.queryKey[0] !== "me" }); router.push("/"); },
  } : null, [q.data, org, qc, router]);
  if (q.error) return <Failure error={q.error} retry={() => q.refetch()} />;
  if (!q.data) return <div className="p-8"><Skeleton className="h-10 w-60" /></div>;
  if (!value) return <>{none}</>;
  return <Ctx.Provider value={value}><div key={org!.id} className="contents" style={org!.settings.brand?.accent ? (accentVars(org!.settings.brand.accent) as React.CSSProperties) : undefined}>{children}</div></Ctx.Provider>;
}
