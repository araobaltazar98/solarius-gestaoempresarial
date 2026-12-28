import { z } from "zod";
import { briefingSchema, dataSchema, fullAddress, PAY_WAYS, phaseOf } from "@/lib/journey";
import { today } from "@/lib/utils";
import { getSession } from "@/lib/server/auth";
import { withSystem } from "@/lib/server/db";
import { assertOrigin, HttpError, toResponse } from "@/lib/server/http";
import { autoContract } from "@/lib/server/send-contract";
import { book, byToken, publicState, results, slots, syncSignature, tell } from "@/lib/server/journey";
export const dynamic = "force-dynamic"; type P = { params: Promise<{ token: string }> };
const body = z.discriminatedUnion("action", [z.object({ action: z.literal("briefing"), data: briefingSchema }), z.object({ action: z.literal("approve") }), z.object({ action: z.literal("question"), text: z.string().trim().min(3, "Escreva sua dúvida.").max(2000) }), z.object({ action: z.literal("data"), data: dataSchema }), z.object({ action: z.literal("book"), at: z.iso.datetime() })]);
const json = (v: unknown) => Response.json(v, { headers: { "Cache-Control": "no-store" } });
/** O token do link é a única credencial. Tudo aqui passa por ele. */
export async function GET(req: Request, { params }: P) {
  try {
    const { token } = await params; const sp = new URL(req.url).searchParams; let j = await withSystem((q) => byToken(q, token));
    if (sp.has("slots")) { if (j.contract_status !== "assinado") throw new HttpError(409, "A reunião ainda não está liberada."); return json(await slots(j)); }
    if (sp.has("results")) return json(await withSystem(async (q) => { if (!(await publicState(q, j)).results) throw new HttpError(409, "Os resultados ainda não estão liberados."); return results(q, j, Number(sp.get("results")) || 30); }));
    if (j.contract_status === "enviado" && j.sign_provider === "autentique") { await syncSignature(j.id).catch((e) => console.error("autentique:", e.message)); j = await withSystem((q) => byToken(q, token)); }
    if (j.proposal_status === "enviada" && !j.proposal_viewed_at && !(await getSession(req.headers))) { // o próprio gestor abrindo o link não conta como visita
      const [f] = await withSystem((q) => q("update journeys set proposal_viewed_at = now() where id = $1 and proposal_viewed_at is null returning id", [j.id])); if (f) await tell(j, "jornada.proposta_vista", `${j.company} abriu a proposta`, "É um bom momento para chamar."); }
    return json(await withSystem((q) => publicState(q, j)));
  } catch (e) { return toResponse(e); }
}
export async function POST(req: Request, { params }: P) {
  try {
    assertOrigin(req); const { token } = await params; const v = body.parse(await req.json().catch(() => { throw new HttpError(400, "Envio inválido."); }));
    if (v.action === "book") { await book(token, v.at); return json(await withSystem(async (q) => publicState(q, await byToken(q, token)))); }
    const [j, note] = await withSystem(async (q) => {
      const j = await byToken(q, token, true); const phase = phaseOf(j); const wrong = () => { throw new HttpError(409, "Esta etapa já passou. Atualize a página."); };
      if (v.action === "briefing") {
        if (!["diagnostico", "proposta_fazer"].includes(phase)) wrong(); const d = v.data; await q("update journeys set briefing = $2, briefing_at = now() where id = $1", [j.id, d]);
        await q("update opportunities set media_budget = $2, estimated_revenue = $3 where id = $1", [j.opportunity_id, d.investe ? d.quanto : 0, d.ticket != null && d.vendas != null ? Math.min(d.ticket * d.vendas, 99_999_999_999) : null]); await q("select app.journey_stage($1, 'Diagnóstico realizado')", [j.opportunity_id]);
        return [j, ["jornada.diagnostico", `${j.company} respondeu ao diagnóstico`, "Já dá para montar a proposta."]] as const;
      }
      if (v.action === "approve") {
        if (phase !== "proposta_enviada") wrong(); if (j.valid_until && j.valid_until < today()) throw new HttpError(409, "Esta proposta venceu. Fale comigo para eu atualizar.");
        await q("update journeys set proposal_answer = 'aprovada', proposal_answer_at = now() where id = $1", [j.id]); await q("select app.journey_stage($1, 'Negociação')", [j.opportunity_id]); return [j, ["jornada.aprovada", `${j.company} aprovou a proposta 🎉`, "Converta em cliente para liberar os próximos passos."]] as const;
      }
      if (v.action === "question") { if (phase !== "proposta_enviada") wrong(); await q("update journeys set proposal_answer = 'duvida', proposal_answer_at = now(), question = $2 where id = $1", [j.id, v.text]); return [j, ["jornada.duvida", `${j.company} tem uma dúvida sobre a proposta`, v.text]] as const; }
      if (!["dados", "contrato"].includes(phase)) wrong(); if (j.sending_at && Date.now() - Date.parse(j.sending_at) < 120_000) throw new HttpError(409, "O contrato já está sendo preparado com os dados anteriores. Aguarde um instante."); const d = v.data; await q("update journeys set contract_data = $2, data_at = now(), contract_text = null where id = $1", [j.id, d]);
      await q("update clients set legal_name = $3, tax_id = $4, address = $5, city = $6, state = $7 where id = $1 and organization_id = $2", [j.client_id, j.organization_id, d.tipo === "pj" ? d.razao_social : d.nome, d.documento, fullAddress(d), d.cidade, d.uf]);
      const up = await q("update client_contacts set name = $3, phone = $4, email = $5 where client_id = $1 and organization_id = $2 and is_decision_maker returning id", [j.client_id, j.organization_id, d.nome, d.telefone, d.email]); if (!up.length) await q("insert into client_contacts(organization_id, client_id, name, phone, email, is_decision_maker) values($1,$2,$3,$4,$5,true)", [j.organization_id, j.client_id, d.nome, d.telefone, d.email]);
      return [j, ["jornada.dados", `${j.company} preencheu os dados do contrato`, `Prefere pagar por ${PAY_WAYS.find((x) => x[0] === d.pagamento)?.[1]}, todo dia ${d.vencimento}.`]] as const;
    });
    await tell(j, note[0], note[1], note[2]); if (v.action === "data") void autoContract(j.id).catch((e) => console.error("contrato automático:", e.message)); return json(await withSystem(async (q) => publicState(q, await byToken(q, token))));
  } catch (e) { return toResponse(e); }
}
