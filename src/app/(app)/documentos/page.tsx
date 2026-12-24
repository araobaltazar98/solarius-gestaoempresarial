"use client";
import Link from "next/link";
import { useMemo } from "react";
import { useSession } from "@/components/session";
import { DataTable, type Col } from "@/components/table";
import { Empty, Page } from "@/components/ui";
import { DocActions, Uploader } from "@/features/shared";
import { useList } from "@/lib/api";
import * as D from "@/lib/domain";
import { bytes, datetime } from "@/lib/utils";
export default function Documents() {
  const { can } = useSession(); const q = useList("documents"); const w = can("documents.write");
  const clients = useMemo(() => [...new Map((q.data ?? []).filter((d) => d.client_id).map((d) => [d.client_id, d.client_name])).entries()].map(([value, label]) => ({ value, label })), [q.data]);
  const cols: Col[] = [{ id: "nome", head: "Documento", value: (r) => r.name }, { id: "cat", head: "Categoria", value: (r) => D.label(D.DOC_CATEGORY, r.category) }, { id: "cliente", head: "Cliente", value: (r) => r.client_name, cell: (r) => (r.client_id ? <Link className="hover:underline" href={`/clientes/${r.client_id}?aba=documentos`}>{r.client_name}</Link> : <span className="text-muted">Interno</span>) }, { id: "tam", head: "Tamanho", right: true, value: (r) => r.size_bytes, cell: (r) => bytes(r.size_bytes) }, { id: "autor", head: "Enviado por", value: (r) => r.author }, { id: "data", head: "Data", value: (r) => r.created_at, cell: (r) => datetime(r.created_at), csv: (r) => datetime(r.created_at) }];
  return <Page title="Documentos" sub="Armazenamento privado. Cada download usa um link que expira em 5 minutos." actions={w && <Uploader primary />}><DataTable module="documentos" query={q} cols={cols} searchPlaceholder="Buscar documento" filters={[{ id: "cat", label: "Categoria", options: D.DOC_CATEGORY, match: (r: any, v) => r.category === v }, { id: "cliente", label: "Cliente", options: clients as any, match: (r: any, v) => r.client_id === v }]} actions={(r) => <DocActions d={r} />} empty={<Empty title="Nenhum documento" action={w && <Uploader primary />}>Contratos assinados, briefings e relatórios ficam reunidos aqui.</Empty>} /></Page>;
}
