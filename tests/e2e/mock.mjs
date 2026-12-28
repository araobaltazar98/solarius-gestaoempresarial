// Servidor de mentira para testar IA e Meta Ads sem chaves reais (porta 4010).
import { createServer } from "node:http";
const tool = (id, name, args) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const doc = { signed: false, sent: 0 };
createServer((req, res) => {
  let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => {
    const send = (s, j) => { res.writeHead(s, { "content-type": "application/json" }); res.end(JSON.stringify(j)); }; const auth = req.headers.authorization ?? "";
    // Autentique
    if (req.url === "/autentique") {
      if (auth !== "Bearer autentique-ok") return send(401, {}); if (b.includes("createDocument(")) { doc.signed = false; doc.sent++; doc.pdf = b.includes("%PDF"); return send(200, { data: { createDocument: { id: "7b1f3c1e-0000-4000-8000-000000000001", signatures: [{ public_id: "x", email: "dono@teste.com", action: null }, { public_id: "11111111-0000-4000-8000-000000000001", email: "ana@clinica.com", action: { name: "SIGN" }, link: null }] } } }); }
      if (b.includes("createLinkToSignature")) return send(200, { data: { createLinkToSignature: { short_link: "https://assina.ae/teste" } } }); if (b.includes("signDocument")) return send(200, { data: { signDocument: true } });
      if (b.includes("document(id")) return send(200, { data: { document: { id: "x", signatures: [{ public_id: "1", email: "ana@clinica.com", action: { name: "SIGN" }, signed: doc.signed ? { created_at: "2026-01-01" } : null }] } } }); return send(200, { data: { me: { id: "1", name: "Arão", email: "dono@teste.com" } } });
    }
    if (req.url === "/_sign") { doc.signed = true; return send(200, doc); }
    if (req.url.startsWith("/ws/")) return send(200, { logradouro: "Avenida Paulista", bairro: "Bela Vista", localidade: "São Paulo", uf: "SP" });
    if (req.url.startsWith("/api/cnpj/")) return send(403, {}); // fonte fora do ar: as outras duas precisam cobrir
    if (req.url.startsWith("/cnpj/")) return send(429, {});
    if (req.url === "/11222333000181") return send(200, { razao_social: "CLINICA EXEMPLO LTDA", cep: "01310100", descricao_tipo_de_logradouro: "AVENIDA", logradouro: "PAULISTA", numero: "1000", bairro: "BELA VISTA", municipio: "SAO PAULO", uf: "SP" });
    if (req.url === "/token") return send(200, { access_token: "g", refresh_token: "r", scope: "https://www.googleapis.com/auth/calendar.events" });
    if (req.url.startsWith("/calendar/")) { if (req.method === "GET") return send(200, { items: [...(doc.open ? [{ id: "w", summary: "Disponível", start: { dateTime: doc.open }, end: { dateTime: new Date(Date.parse(doc.open) + 3 * 36e5).toISOString() } }] : []), ...(doc.busy ? [{ id: "z", start: { dateTime: doc.busy }, end: { dateTime: new Date(Date.parse(doc.busy) + 36e5).toISOString() }, summary: "Dentista" }] : [])] }); if (req.method === "POST") doc.event = JSON.parse(b); return send(200, { id: "ev1", hangoutLink: "https://meet.google.com/abc-defg-hij" }); }
    if (req.url.startsWith("/_open?")) { doc.open = decodeURIComponent(req.url.slice(7)); return send(200, doc); }
    if (req.url.startsWith("/_busy?")) { doc.busy = decodeURIComponent(req.url.slice(7)).replace(/^0$/, ""); return send(200, doc); }
    if (auth !== "Bearer chave-boa-123") return send(401, { error: { message: "invalid key" } });
    if (req.url.endsWith("/models")) return send(200, { data: [{ id: "gpt-teste" }, { id: "text-embedding-x" }] });
    if (req.url.includes("/me/adaccounts")) return send(200, { data: [{ account_id: "123", name: "Conta" }] });
    if (req.url.includes("/insights")) { const d = (n) => new Date(Date.now() - 3 * 36e5 - n * 864e5).toISOString().slice(0, 10); return send(200, { data: [1, 2, 3, 4, 5].map((n) => ({ date_start: d(n), campaign_name: "Leads", spend: String(100 + n * 10), impressions: "5000", reach: "4000", clicks: "90", actions: [{ action_type: "lead", value: String(4 + n) }] })) }); }
    const j = JSON.parse(b); const last = j.messages.at(-1); const out = (message) => send(200, { choices: [{ message }] });
    if (j.messages[0].content.startsWith("Você resume")) return out({ content: "```json\n" + JSON.stringify({ resumo: "Cliente quer mais leads.", decisoes: [{ texto: "Revisar o orçamento", trecho: "vamos revisar o orçamento", incerto: false }], tarefas: [{ texto: "Revisar orçamento de mídia", trecho: "vamos revisar o orçamento", responsavel: "Arão", prazo: null }, { texto: "Comprar drone", trecho: "frase que ninguém disse aqui" }], problemas: [], oportunidades: [], insatisfacao: [], proximos_passos: [], mensagem: "Olá, Ana! Obrigado pela conversa." }) + "\n```" });
    if (last.role === "tool") { const t = j.messages.filter((m) => m.role === "tool").map((m) => m.content).join(" "); return out({ content: `Fato: consultei ${t.includes("Clínica Mensal") ? "os clientes de teste" : "nada"}.` }); }
    out({ content: null, tool_calls: [tool("a", "clientes", {}), tool("b", "propor_tarefa", { titulo: "Ligar para a Clínica", cliente: "Clínica Mensal" }), tool("c", "indicadores", {}), tool("d", "rentabilidade", {}), tool("e", "financeiro", {}), tool("f", "performance", {}), tool("g", "reunioes", {}), tool("h", "capacidade_equipe", {}), tool("i", "tarefas", {}), tool("j", "pipeline", {}), tool("k", "contratos", { vence_em_ate_dias: 60 })] });
  });
}).listen(4010);
