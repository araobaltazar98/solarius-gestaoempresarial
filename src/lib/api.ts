"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

let org = "";
export const setApiOrg = (id: string) => { org = id; };
export const currentOrg = () => org;
export class ApiError extends Error { constructor(public status: number, message: string, public fields?: Record<string, string>) { super(message); } }

export async function api<T = any>(path: string, init: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch("/api" + path, { method: init.method ?? (init.body || init.form ? "POST" : "GET"), headers: { ...(org && { "x-org-id": org }), ...(init.body !== undefined && { "content-type": "application/json" }) }, body: init.form ?? (init.body !== undefined ? JSON.stringify(init.body) : undefined) });
  } catch { throw new ApiError(0, "Sem conexão com o servidor. Verifique sua internet."); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && !location.pathname.startsWith("/login")) location.href = "/login";
    throw new ApiError(res.status, data.error ?? "Erro inesperado. Tente novamente.", data.fields);
  }
  return data;
}
export const rpc = <T = any>(name: string, body: unknown = {}) => api<T>("/rpc/" + name, { body });

type Filters = Record<string, string | undefined | null>;
export function useList<T = any>(resource: string, filters: Filters = {}, enabled = true) {
  const qs = new URLSearchParams(Object.entries(filters).filter(([, v]) => v) as [string, string][]).toString();
  return useQuery<T[]>({ queryKey: [org, resource, "list", qs], queryFn: () => api(`/r/${resource}${qs ? "?" + qs : ""}`), enabled });
}
export const useOne = <T = any>(resource: string, id: string) => useQuery<T>({ queryKey: [org, resource, id], queryFn: () => api(`/r/${resource}/${id}`) });
export const useTeam = () => useQuery({ queryKey: [org, "team"], queryFn: () => api("/team"), staleTime: 60_000 });

/** Mutação com aviso de sucesso/erro. Recarrega tudo que está na tela: um contrato altera cliente, dashboard e histórico. */
export function useAct<V = any, R = any>(fn: (v: V) => Promise<R>, ok?: string | ((r: R) => string), silentError = false) {
  const qc = useQueryClient();
  return useMutation<R, ApiError, V>({
    mutationFn: fn,
    onSuccess: async (r) => { await qc.invalidateQueries(); if (ok) toast.success(typeof ok === "string" ? ok : ok(r)); },
    onError: (e) => { if (!silentError) toast.error(e.message); },
  });
}
export const save = (resource: string, id: string | undefined, body: unknown) => api(`/r/${resource}${id ? "/" + id : ""}`, { method: id ? "PATCH" : "POST", body });
export const destroy = (resource: string, id: string) => api(`/r/${resource}/${id}`, { method: "DELETE" });
export async function openDocument(id: string) { const { url } = await api(`/documents/${id}`, { method: "POST", body: {} }); location.href = url; }
