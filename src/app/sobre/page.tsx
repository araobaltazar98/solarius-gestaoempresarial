import Link from "next/link";
import { Block, Items, PublicPage } from "@/components/public-page";
export const metadata = { title: "Sobre", description: "Sistema de gestão e acompanhamento de clientes da assessoria de marketing Arão Baltazar." };
export default function Page() {
  return <PublicPage title="Gestão e acompanhamento de clientes" sub="O sistema da assessoria de marketing Arão Baltazar. Também aparece no Google com o nome araobaltazar-gestaoapp.">
    <Block title="Para que serve"><p>Reúne em um só lugar o atendimento de cada cliente, da primeira conversa aos resultados das campanhas.</p><Items>
      <li>O cliente recebe um link próprio, responde ao diagnóstico e vê a proposta.</li><li>Preenche os dados, assina o contrato e escolhe o horário da reunião.</li><li>Depois, acompanha os resultados pelo mesmo link.</li></Items></Block>
    <Block title="Por que o sistema usa a Google Agenda"><p>O responsável pela assessoria conecta a própria agenda. O sistema mostra ao cliente apenas os horários livres e cria a reunião escolhida, com link do Google Meet e convite por e-mail.</p><p>O cliente não precisa conectar nenhuma conta do Google e nunca vê os outros compromissos da agenda.</p></Block>
    <Block title="Seus dados"><p>Veja o que é coletado, para quê e como pedir a exclusão na <Link href="/privacidade" className="font-medium text-gold-ink underline underline-offset-2">Política de Privacidade</Link>.</p></Block>
  </PublicPage>;
}
