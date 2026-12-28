import { Block, CONTACT, Items, PublicPage } from "@/components/public-page";
export const metadata = { title: "Política de Privacidade", description: "Como o sistema Arão Baltazar coleta, usa e protege dados." };
const a = "font-medium text-gold-ink underline underline-offset-2 break-words";
const mail = <a href={`mailto:${CONTACT}`} className={a}>{CONTACT}</a>;
export default function Page() {
  return <PublicPage title="Política de Privacidade" sub="Vale para o sistema em gestao.araobaltazar.com.br (araobaltazar-gestaoapp). Atualizada em 28 de dezembro de 2026.">
    <Block title="Quem é o responsável"><p>Arão Baltazar, da assessoria de marketing Arão Baltazar, decide como os dados deste sistema são usados. Para qualquer assunto sobre privacidade, escreva para {mail}.</p></Block>
    <Block title="Quais dados coletamos"><Items>
      <li><b>De clientes e interessados:</b> nome, empresa, e-mail, telefone, CPF ou CNPJ, endereço, forma de pagamento preferida, respostas do diagnóstico, dúvidas enviadas, proposta, contrato e reuniões.</li>
      <li><b>De quem usa o painel:</b> nome, e-mail, senha protegida por criptografia irreversível, endereço IP e navegador de cada acesso.</li>
      <li><b>De campanhas:</b> investimento, impressões, cliques e leads das contas de anúncio conectadas.</li></Items>
      <p>Não pedimos nem guardamos número de cartão.</p></Block>
    <Block title="Para que usamos"><Items><li>Preparar propostas e contratos e prestar o serviço contratado.</li><li>Marcar reuniões e falar com você.</li><li>Mostrar resultados e controlar cobranças.</li><li>Proteger o acesso e cumprir obrigações legais.</li></Items>
      <p>As bases legais são a execução do contrato e dos passos anteriores a ele, o cumprimento de obrigação legal e o legítimo interesse em manter o sistema seguro. Não vendemos dados nem os usamos para anúncios de terceiros.</p></Block>
    <Block title="Dados da Google Agenda"><p>Só a agenda de quem administra o sistema é conectada, com autorização dada na tela do Google.</p><Items>
      <li><b>O que acessamos:</b> os eventos da agenda principal, como título, horário e se o período está ocupado.</li>
      <li><b>Para quê:</b> mostrar os compromissos ao administrador, calcular os horários livres e criar ou remarcar a reunião com o cliente.</li>
      <li><b>O que guardamos:</b> a autorização de acesso, cifrada, e o identificador e o link das reuniões criadas pelo sistema. Os demais eventos são consultados na hora e não são gravados.</li>
      <li><b>Com quem compartilhamos:</b> com ninguém. O cliente vê apenas os horários livres e a própria reunião.</li></Items>
      <p>Esses dados não são vendidos, não são usados em publicidade e não são enviados a ferramentas de inteligência artificial nem usados para treiná-las.</p>
      <p>O uso das informações recebidas das APIs do Google segue a <a className={a} href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">Política de Dados do Usuário dos Serviços de API do Google</a>, incluindo os requisitos de Uso Limitado.</p>
      <p>O acesso pode ser retirado a qualquer momento em <a className={a} href="https://myaccount.google.com/permissions" target="_blank" rel="noreferrer">myaccount.google.com/permissions</a> ou no botão Desconectar do sistema.</p></Block>
    <Block title="Quem mais recebe dados"><p>Apenas os serviços necessários para cada etapa:</p><Items>
      <li><b>Autentique:</b> contrato e dados de quem assina.</li><li><b>Google:</b> e-mail do convidado, título e horário da reunião.</li><li><b>Consultas de CEP e CNPJ:</b> somente o número digitado, para preencher o endereço.</li>
      <li><b>Meta:</b> usada para importar os números das campanhas.</li><li><b>OpenAI ou Anthropic:</b> quando o administrador usa os recursos de inteligência artificial, recebem as informações necessárias para responder, como dados do cliente e anotações de reunião.</li>
      <li><b>Hospedagem e automações:</b> o provedor do servidor e ferramentas conectadas pelo administrador.</li></Items><p>Alguns desses serviços podem processar dados fora do Brasil. Também podemos entregar dados quando a lei exigir.</p></Block>
    <Block title="Segurança e prazo"><p>A conexão é protegida por HTTPS, as chaves de integração são cifradas e cada pessoa da equipe só acessa o que sua função permite. O link do cliente é pessoal: não o compartilhe com quem não deve ver essas informações.</p>
      <p>Guardamos os dados enquanto houver atendimento ou contrato e, depois, pelo prazo que a lei exigir. Cópias de segurança automáticas são apagadas após cerca de 14 dias.</p></Block>
    <Block title="Cookies"><p>Usamos apenas o necessário para manter o acesso ao painel, lembrar preferências e guardar no seu navegador o rascunho do diagnóstico. Não há cookies de publicidade.</p></Block>
    <Block title="Seus direitos"><p>Pela Lei Geral de Proteção de Dados (LGPD), você pode pedir confirmação, acesso, correção, portabilidade ou exclusão dos seus dados, além de informações sobre com quem foram compartilhados. Escreva para {mail}. Você também pode recorrer à Autoridade Nacional de Proteção de Dados (ANPD).</p></Block>
    <Block title="Mudanças"><p>Se esta política mudar, a nova versão será publicada nesta página, com a data atualizada.</p></Block>
  </PublicPage>;
}
