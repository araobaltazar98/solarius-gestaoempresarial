// Servidor de mentira para testar IA e Meta Ads sem chaves reais (porta 4010).
import { createServer } from "node:http";
const tool = (id, name, args) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
createServer((req, res) => {
  let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => {
    const send = (s, j) => { res.writeHead(s, { "content-type": "application/json" }); res.end(JSON.stringify(j)); }; const auth = req.headers.authorization ?? "";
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
