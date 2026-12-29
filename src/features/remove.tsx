"use client";
import { Trash2 } from "lucide-react";
import { useSession } from "@/components/session";
import { Button, useConfirm } from "@/components/ui";
import { rpc, useAct } from "@/lib/api";
const say = (n: number, one: string, many: string) => (n === 1 ? one : `${n} ${many}`);
/** Lixeira visível na linha. Abre sempre a confirmação, sem sair da tela. */
export const Trash = ({ name, onClick }: { name: string; onClick: () => void }) => <Button variant="ghost" size="icon" className="text-muted hover:text-bad" aria-label={`Excluir ${name}`} title="Excluir" onClick={(e) => { e.preventDefault(); e.stopPropagation(); onClick(); }}><Trash2 /></Button>;
/** Exclui um ou vários clientes. Quem não é proprietário só arquiva. */
export function useRemoveClients() {
  const { owner } = useSession(); const confirm = useConfirm(); const act = useAct((v: { ids: string[]; mode: string }) => rpc("remove_clients", v), (r: any) => (r.mode === "delete" ? say(r.n, "Cliente excluído.", "clientes excluídos.") : say(r.n, "Cliente arquivado.", "clientes arquivados.")));
  return (l: { id: string; name: string; archived?: boolean }[], after?: () => void) => {
    const run = (mode: string) => async () => { await act.mutateAsync({ ids: l.map((x) => x.id), mode }); after?.(); }; const what = l.length === 1 ? l[0].name : `${l.length} clientes`; const old = l.every((x) => x.archived); const list = l.length > 1 && <p className="mb-3 text-ink">{l.slice(0, 8).map((x) => x.name).join(", ")}{l.length > 8 && ` e mais ${l.length - 8}`}</p>;
    if (!owner) return confirm({ title: `Arquivar ${what}?`, body: <>{list}Sai das listas e dos indicadores. Dá para restaurar depois.</>, action: "Arquivar", run: run("archive") });
    confirm({ title: `Excluir ${what}?`, body: <>{list}Apaga também contratos, cobranças, inclusive as já recebidas, reuniões, arquivos e o link. Não dá para desfazer.{!old && <span className="mt-3 block">Se quiser guardar o histórico, arquive: sai das listas e dos indicadores, mas dá para restaurar.</span>}</>, action: "Excluir de vez", run: run("delete"), ...(!old && { alt: { label: "Só arquivar", run: run("archive") } }) });
  };
}
/** Negociação que ainda não virou cliente some com proposta e link; se já virou, vale a exclusão do cliente. */
export function useRemoveJourney() {
  const { can } = useSession(); const confirm = useConfirm(); const client = useRemoveClients(); const act = useAct((id: string) => rpc("remove_journey", { id }), "Excluído.");
  const allowed = (j: any) => (j.client_id ? can("clients.delete") : can("pipeline.write"));
  const remove = (j: any, after?: () => void) => (j.client_id ? client([{ id: j.client_id, name: j.company }], after) : confirm({ title: `Excluir ${j.company}?`, body: "Apaga as respostas, a proposta e o link, que para de funcionar na hora. Não dá para desfazer. Se ele só não fechou, use “Não fechou” para guardar o motivo.", run: async () => { await act.mutateAsync(j.id); after?.(); } }));
  return { allowed, remove };
}
export function useRemoveTransactions() {
  const confirm = useConfirm(); const act = useAct((ids: string[]) => rpc("remove_transactions", { ids }), (r: any) => say(r.n, "Lançamento excluído.", "lançamentos excluídos."));
  return (l: any[], after?: () => void) => { const paid = l.filter((t) => t.status === "pago").length; confirm({ title: l.length === 1 ? `Excluir “${l[0].description}”?` : `Excluir ${l.length} lançamentos?`, body: <>{paid > 0 && <span className="mb-2 block text-warn">{l.length === 1 ? "Este valor já consta como pago" : `${paid} já ${paid === 1 ? "consta" : "constam"} como pago`} e sai dos totais.</span>}Não dá para desfazer.{l.some((t) => t.auto_key) && " As cobranças criadas pelo contrato não voltam a ser geradas neste mês."}</>, run: async () => { await act.mutateAsync(l.map((t) => t.id)); after?.(); } }); };
}
export function useRemoveContract() {
  const { can, owner } = useSession(); const confirm = useConfirm(); const act = useAct((id: string) => rpc("remove_contract", { id }), "Contrato excluído."); const draft = (c: any) => ["rascunho", "em_negociacao", "aguardando_assinatura"].includes(c.status);
  return { allowed: (c: any) => can("contracts.delete") && (draft(c) || owner), remove: (c: any, after?: () => void) => confirm({ title: `Excluir ${c.number}?`, body: draft(c) ? "Não dá para desfazer." : "O valor sai do MRR e as cobranças em aberto deste contrato são apagadas. O que já foi recebido continua no financeiro. Se o cliente apenas saiu, prefira editar e encerrar o contrato, para manter o histórico.", run: async () => { await act.mutateAsync(c.id); after?.(); } }) };
}
