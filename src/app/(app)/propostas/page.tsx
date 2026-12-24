"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable, type Col } from "@/components/table";
import { Button, Empty, Page, Status } from "@/components/ui";
import { useList } from "@/lib/api";
import * as D from "@/lib/domain";
import { brl, date } from "@/lib/utils";
export default function Proposals() {
  const q = useList("proposals"); const router = useRouter();
  const cols: Col[] = [{ id: "n", head: "Proposta", value: (r) => r.number }, { id: "e", head: "Empresa", value: (r) => r.company }, { id: "t", head: "Título", value: (r) => r.title }, { id: "s", head: "Status", value: (r) => D.label(D.PROPOSAL_STATUS, r.status), cell: (r) => <Status options={D.PROPOSAL_STATUS} value={r.status} /> }, { id: "m", head: "Mensal", right: true, value: (r) => r.monthly_total, cell: (r) => brl(r.monthly_total) }, { id: "u", head: "Único", right: true, value: (r) => r.one_time_total, cell: (r) => brl(r.one_time_total) }, { id: "v", head: "Validade", value: (r) => r.valid_until, cell: (r) => date(r.valid_until) }];
  return <Page title="Propostas"><DataTable module="propostas" query={q} cols={cols} onRow={(r) => router.push(`/propostas/${r.id}`)} filters={[{ id: "s", label: "Status", options: D.PROPOSAL_STATUS, match: (r: any, v) => r.status === v }]} empty={<Empty title="Nenhuma proposta" action={<Button asChild variant="primary"><Link href="/pipeline">Ir para o pipeline</Link></Button>}>Abra uma oportunidade e clique em Nova proposta.</Empty>} /></Page>;
}
