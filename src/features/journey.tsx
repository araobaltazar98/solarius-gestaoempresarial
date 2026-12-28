"use client";
import { Copy, ExternalLink, MessageCircle, MoreHorizontal } from "lucide-react";
import { toast } from "sonner";
import { useSession } from "@/components/session";
import { Badge, Button, Dropdown, Item, useConfirm } from "@/components/ui";
import { rpc, useAct } from "@/lib/api";
import { PHASES, phaseOf } from "@/lib/journey";
export const linkOf = (j: any) => `${typeof location === "undefined" ? "" : location.origin}/c/${j.token}`;
const hi = (j: any) => { const n = (j.contract_data?.nome || j.decision_maker || "").trim().split(" ")[0]; return n ? `Oi, ${n}!` : "Oi!"; };
/** Mensagem pronta para cada momento, sempre com o mesmo link. */
export function message(j: any) {
  const u = linkOf(j); switch (phaseOf(j)) {
    case "diagnostico": return `${hi(j)} Para eu montar a sua proposta, responde essas perguntinhas? Leva uns 2 minutos:\n${u}\n\nGuarda esse link, é por ele que você vai acompanhar tudo.`;
    case "proposta_enviada": return `${hi(j)} Sua proposta está pronta. É no mesmo link de antes:\n${u}\n\nSe estiver tudo certo, dá para aprovar por lá mesmo. Qualquer dúvida, me chama.`;
    case "dados": return `${hi(j)} Que bom ter você comigo! O próximo passo é preencher seus dados para o contrato, é rapidinho:\n${u}`;
    case "assinar": return `${hi(j)} Seu contrato está pronto para assinar. É tudo pelo celular:\n${u}`;
    case "reuniao": return `${hi(j)} Contrato assinado! Agora escolhe o melhor horário para a nossa reunião:\n${u}`;
    case "resultados": return `${hi(j)} Seus resultados estão atualizados aqui:\n${u}`;
    default: return `${hi(j)} Você acompanha tudo por este link:\n${u}`;
  }
}
const phone = (j: any) => { const d = String(j.contract_data?.telefone || j.phone || "").replace(/\D/g, ""); return d.length >= 10 ? (d.length <= 11 ? "55" + d : d) : ""; };
export const PhaseBadge = ({ j }: { j: any }) => { const p = PHASES[phaseOf(j)]; const extra = phaseOf(j) === "proposta_enviada" && j.proposal_answer === "duvida"; return j.contract_status === "recusado" ? <Badge tone="red">Contrato recusado</Badge> : extra ? <Badge tone="amber">Cliente com dúvida</Badge> : <Badge tone={p.tone}>{p.label}</Badge>; };
export function ShareLink({ j, primary }: { j: any; primary?: boolean }) {
  const confirm = useConfirm(); const { can } = useSession(); const renew = useAct(() => rpc("journey_renew", { id: j.id }), "Link novo criado. Envie de novo ao cliente."); const copy = () => navigator.clipboard.writeText(linkOf(j)).then(() => toast.success("Link copiado."), () => toast.error("Copie pelo botão Abrir."));
  return <div className="flex flex-wrap gap-2"><Button asChild variant={primary ? "primary" : "secondary"}><a href={`https://wa.me/${phone(j)}?text=${encodeURIComponent(message(j))}`} target="_blank" rel="noreferrer noopener"><MessageCircle />Enviar no WhatsApp</a></Button><Button onClick={copy}><Copy />Copiar link</Button><Dropdown trigger={<Button size="icon" className="size-10" aria-label="Mais opções do link"><MoreHorizontal /></Button>}><Item onSelect={() => open(linkOf(j), "_blank", "noopener")}><ExternalLink />Ver como o cliente</Item>{can("pipeline.write") && <Item danger onSelect={() => confirm({ title: "Trocar o link?", body: "O endereço atual para de funcionar na hora. Use se o link caiu em mãos erradas.", action: "Trocar link", run: () => renew.mutateAsync(undefined) })}>Trocar o link</Item>}</Dropdown></div>;
}
