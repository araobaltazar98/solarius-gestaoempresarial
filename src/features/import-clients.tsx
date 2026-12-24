"use client";
import Papa from "papaparse";
import { useRef, useState } from "react";
import { Badge, Button, Modal } from "@/components/ui";
import { api, useAct } from "@/lib/api";
import { CLIENT_STATUS, schemas } from "@/lib/domain";
import { downloadCsv, normalize } from "@/lib/utils";

const COLS: [string, string, string[]][] = [["trade_name", "Nome fantasia", ["nome", "cliente", "empresa"]], ["legal_name", "Razão social", []], ["tax_id", "CNPJ/CPF", ["cnpj", "cpf", "cnpj ou cpf"]], ["niche", "Nicho", ["segmento"]], ["city", "Cidade", []], ["state", "Estado", ["uf"]], ["website", "Site", []], ["instagram", "Instagram", []], ["source", "Origem", []], ["status", "Status", []], ["relationship_start", "Início", ["inicio do relacionamento", "data de inicio"]], ["media_budget_monthly", "Verba mensal de mídia", ["verba", "verba de midia"]]];
const schema = schemas.clients.pick(Object.fromEntries(COLS.map(([k]) => [k, true])) as any);
export function parseRows(records: Record<string, string>[]) {
  return records.map((r, i) => {
    const v: Record<string, unknown> = {};
    for (const [h, val] of Object.entries(r)) { const c = COLS.find(([k, l, alt]) => [k, l, ...alt].some((x) => normalize(x) === normalize(h).trim())); if (c && v[c[0]] === undefined) v[c[0]] = val?.trim(); }
    v.status = CLIENT_STATUS.find((s) => [s.value, s.label].some((x) => normalize(x) === normalize(v.status)))?.value ?? (v.status ? v.status : "ativo");
    if (typeof v.relationship_start === "string") v.relationship_start = v.relationship_start.replace(/^(\d{2})\/(\d{2})\/(\d{4})$/, "$3-$2-$1");
    const p = schema.safeParse(v);
    return { line: i + 2, name: String(v.trade_name ?? ""), data: p.success ? p.data : null, error: p.success ? "" : p.error.issues[0].message };
  });
}
export function ImportClients({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [rows, setRows] = useState<ReturnType<typeof parseRows>>([]); const [err, setErr] = useState(""); const input = useRef<HTMLInputElement>(null);
  const good = rows.filter((r) => r.data);
  const act = useAct(() => api("/import/clients", { body: { rows: good.map((r) => r.data) } }), (r) => `${r.imported} clientes importados.`);
  const close = () => { setRows([]); setErr(""); onClose(); };
  return <Modal wide open={open} onClose={close} title="Importar clientes" description="Nada é gravado antes de você conferir a prévia." footer={rows.length > 0 && <><Button onClick={() => setRows([])}>Trocar arquivo</Button><Button variant="primary" disabled={!good.length} loading={act.isPending} onClick={() => act.mutate(undefined, { onSuccess: close })}>Importar {good.length} {good.length === 1 ? "cliente" : "clientes"}</Button></>}>
    {!rows.length ? <div className="space-y-4 text-sm"><p>Envie um CSV com cabeçalho. Só a coluna <b>Nome fantasia</b> é obrigatória.</p>{err && <p role="alert" className="text-bad">{err}</p>}<div className="flex flex-wrap gap-2"><Button variant="primary" onClick={() => input.current?.click()}>Escolher CSV</Button><Button onClick={() => downloadCsv("modelo-clientes", COLS.map((c) => c[1]), [["Empresa Exemplo", "Empresa Exemplo Ltda", "", "Saúde", "Santos", "SP", "", "@exemplo", "Indicação", "Ativo", "01/03/2026", "5000,00"]])}>Baixar modelo</Button></div>
      <input ref={input} hidden type="file" accept=".csv,text/csv" aria-label="Arquivo CSV" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; setErr(""); Papa.parse<Record<string, string>>(f, { header: true, skipEmptyLines: "greedy", transformHeader: (h) => h.replace(/^\ufeff/, ""), complete: (r) => { const x = parseRows(r.data); if (!x.length) setErr("O arquivo não tem linhas."); else if (x.length > 1000) setErr("Máximo de 1.000 linhas por importação."); else setRows(x); }, error: () => setErr("Não foi possível ler o arquivo.") }); }} /></div>
      : <><p className="mb-3 text-sm">{good.length} prontos{rows.length > good.length && <>, <span className="text-bad">{rows.length - good.length} com erro (não serão importados)</span></>}</p><div className="max-h-[45vh] overflow-auto rounded-lg border"><table className="w-full text-sm"><tbody>{rows.map((r) => <tr key={r.line} className="border-b last:border-0"><td className="px-3 py-2 text-muted">{r.line}</td><td className="px-3 py-2">{r.name || "—"}</td><td className="px-3 py-2">{r.error ? <Badge tone="red">{r.error}</Badge> : <Badge tone="green">Pronto</Badge>}</td></tr>)}</tbody></table></div></>}
  </Modal>;
}
