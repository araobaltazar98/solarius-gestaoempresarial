import "server-only";
import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import { fullAddress, type ContractData } from "../journey";
import { brl, date, taxId, today } from "../utils";

export type Provider = { name: string; tax_id: string; address: string; city: string; email: string };
export type Terms = { start: string; months: number; due_day: number; payment: string };
export const DEFAULT_TEMPLATE = `# Contrato de prestação de serviços de marketing digital

CONTRATANTE: {{contratante}}.

CONTRATADA: {{contratada}}.

As partes combinam o seguinte:

## 1. O que está incluído
A CONTRATADA prestará à CONTRATANTE os seguintes serviços:
{{servicos}}

## 2. Investimento em anúncios
O valor investido nas plataformas (Meta, Google e outras) é pago pela CONTRATANTE diretamente a elas e não está incluído no preço dos serviços.

## 3. Preço e pagamento
{{preco}} O pagamento será feito por {{forma_pagamento}}, com vencimento todo dia {{dia_vencimento}}. Em caso de atraso, incidem multa de 2% e juros de 1% ao mês.

## 4. Prazo
Este contrato começa em {{inicio}} e {{prazo}}. Qualquer parte pode encerrá-lo com aviso escrito de 30 dias de antecedência, sendo devidos os valores até a data do encerramento.

## 5. Responsabilidades da CONTRATADA
Executar os serviços com zelo, informar os resultados com transparência e guardar sigilo sobre as informações recebidas. A CONTRATADA não garante volume de vendas ou de contatos, que depende também do mercado, da oferta e do atendimento da CONTRATANTE.

## 6. Responsabilidades da CONTRATANTE
Fornecer informações corretas, liberar os acessos necessários, aprovar os materiais em tempo hábil e responder pela veracidade do que for anunciado.

## 7. Dados pessoais
As partes cumprirão a Lei Geral de Proteção de Dados (Lei nº 13.709/2018) e usarão os dados pessoais recebidos somente para executar este contrato.

## 8. Contas e materiais
As contas de anúncios e os dados gerados nelas pertencem à CONTRATANTE. Os materiais criados podem ser usados por ela após o pagamento dos valores devidos.

## 9. Foro
Fica eleito o foro de {{cidade_foro}} para resolver qualquer questão deste contrato.

{{cidade_foro}}, {{data}}.`;
const PAY: Record<string, string> = { pix: "Pix", boleto: "boleto bancário", cartao: "cartão de crédito", transferencia: "transferência bancária", outro: "meio combinado entre as partes" };
export function fillContract(tpl: string, d: ContractData, p: Provider, t: Terms, items: { name: string; qty: number; price: number; monthly: boolean }[]) {
  const sum = (m: boolean) => items.filter((i) => i.monthly === m).reduce((a, i) => a + i.qty * i.price, 0); const monthly = sum(true), once = sum(false);
  const doc = (v: string) => `${v.replace(/\W/g, "").length === 11 ? "CPF" : "CNPJ"} nº ${taxId(v.replace(/\W/g, "").toUpperCase())}`;
  const v: Record<string, string> = {
    contratante: `${d.tipo === "pj" ? `${d.razao_social}, ${doc(d.documento)}, com sede em ${fullAddress(d)}, representada por ${d.nome}` : `${d.nome}, ${doc(d.documento)}, com endereço em ${fullAddress(d)}`}, telefone ${d.telefone}, e-mail ${d.email}`,
    contratada: `${p.name}, ${doc(p.tax_id)}, com endereço em ${p.address}, e-mail ${p.email}`,
    servicos: items.map((i) => `- ${i.name}${i.qty !== 1 ? ` (${String(i.qty).replace(".", ",")})` : ""}`).join("\n") || "- Serviços descritos na proposta aprovada",
    preco: [monthly > 0 && `A CONTRATANTE pagará ${brl(monthly)} por mês.`, once > 0 && `A CONTRATANTE pagará ${brl(once)} em parcela única, referente à implementação.`].filter(Boolean).join(" ") || "O preço é o da proposta aprovada.",
    valor_mensal: brl(monthly), valor_unico: brl(once), forma_pagamento: PAY[t.payment] ?? PAY.outro, dia_vencimento: String(t.due_day), inicio: date(t.start), prazo: t.months ? `vale por ${t.months} ${t.months === 1 ? "mês" : "meses"}` : "vale por prazo indeterminado",
    cidade_foro: p.city, data: date(today()), nome: d.nome, razao_social: d.razao_social, documento: taxId(d.documento), endereco: fullAddress(d), telefone: d.telefone, email: d.email,
  };
  return tpl.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k) => v[k] ?? m);
}
/** "# " título, "## " subtítulo, "- " item. As fontes padrão do PDF cobrem o português; outros símbolos viram "?". */
export async function contractPdf(text: string, title: string) {
  const pdf = await PDFDocument.create(); pdf.setTitle(title); pdf.setLanguage("pt-BR"); const reg = await pdf.embedFont(StandardFonts.Helvetica), bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const W = 595.28, H = 841.89, M = 62; let page = pdf.addPage([W, H]), y = H - M;
  const safe = (s: string, f: PDFFont) => { const s2 = s.replace(/[\u00a0\u202f]/g, " ").replace(/\t/g, "    "); let o = ""; for (const c of s2) { try { f.encodeText(c); o += c; } catch { o += "?"; } } return o; };
  const write = (raw: string, f: PDFFont, size: number, gap: number, indent = 0) => {
    const max = W - 2 * M - indent; const words = safe(raw, f).split(" ").flatMap((w) => { if (f.widthOfTextAtSize(w, size) <= max) return [w]; const p: string[] = []; let c = ""; for (const ch of w) { if (f.widthOfTextAtSize(c + ch, size) > max) { p.push(c); c = ""; } c += ch; } return [...p, c]; });
    const lines: string[] = []; let l = ""; for (const w of words) { const n = l ? l + " " + w : w; if (f.widthOfTextAtSize(n, size) > max) { lines.push(l); l = w; } else l = n; } lines.push(l);
    if (f === bold && y - lines.length * size * 1.5 - 40 < M) { page = pdf.addPage([W, H]); y = H - M; }
    for (const x of lines) { if (y - size < M) { page = pdf.addPage([W, H]); y = H - M; } page.drawText(x, { x: M + indent, y: y - size, size, font: f, color: rgb(0.1, 0.1, 0.12) }); y -= size * 1.5; } y -= gap;
  };
  for (const raw of text.replace(/\r/g, "").split("\n")) { const s = raw.trim(); if (!s) { y -= 4; continue; } if (s.startsWith("## ")) { y -= 6; write(s.slice(3), bold, 11.5, 2); } else if (s.startsWith("# ")) write(s.slice(2), bold, 15, 8); else if (s.startsWith("- ")) write("• " + s.slice(2), reg, 10.5, 1, 10); else write(s, reg, 10.5, 3); }
  const n = pdf.getPageCount(); pdf.getPages().forEach((p, i) => p.drawText(`${i + 1} de ${n}`, { x: W - M - 28, y: 32, size: 8.5, font: reg, color: rgb(0.45, 0.45, 0.5) }));
  return Buffer.from(await pdf.save());
}
