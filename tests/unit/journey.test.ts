import { expect, it } from "vitest";
import { briefingSchema, dataSchema, freeSlots, isWindow, phaseOf, SCHEDULING, windowSlots } from "@/lib/journey";
const now = Date.parse("2027-01-04T11:00:00Z"); // segunda, 8h em São Paulo
it("oferece só horários dentro da regra, com antecedência e livres", () => {
  const d = freeSlots(now, SCHEDULING, [{ start: Date.parse("2027-01-05T14:30:00Z"), end: Date.parse("2027-01-05T15:10:00Z") }]); expect(d[0].day).toBe("2027-01-05");
  expect(d[0].times.map((t) => t.slice(11, 16))).toEqual(["12:00", "13:00", "17:00", "18:00", "19:00", "20:00"]); // 11h ocupado, 12h e 13h na pausa
  expect(d.some((x) => [0, 6].includes(new Date(x.day + "T12:00:00Z").getUTCDay()))).toBe(false);
});
it("pula feriado nacional", () => { expect(freeSlots(Date.parse("2026-12-30T11:00:00Z"), SCHEDULING, []).map((x) => x.day)).not.toContain("2027-01-01"); });
it("fases seguem a ordem", () => {
  const j: any = { contract_status: "nenhum" }; expect(phaseOf(j)).toBe("diagnostico"); j.briefing_at = 1; expect(phaseOf(j)).toBe("proposta_fazer"); j.proposal_status = "enviada"; expect(phaseOf(j)).toBe("proposta_enviada"); j.proposal_answer = "aprovada"; expect(phaseOf(j)).toBe("aprovada");
  j.client_id = "c"; expect(phaseOf(j)).toBe("dados"); j.data_at = 1; expect(phaseOf(j)).toBe("contrato"); j.contract_status = "enviado"; expect(phaseOf(j)).toBe("assinar"); j.contract_status = "assinado"; expect(phaseOf(j)).toBe("reuniao"); j.meeting_id = "m"; expect(phaseOf(j)).toBe("preparo"); j.meeting_status = "cancelada"; expect(phaseOf(j)).toBe("reuniao"); j.live_at = 1; expect(phaseOf(j)).toBe("resultados");
});
it("valida respostas e dados do contrato", () => {
  const b = { investe: true, quanto: 100, onde: ["outros"], ticket: null, vendas: null, crm: "nao" }; expect(briefingSchema.safeParse(b).success).toBe(false); expect(briefingSchema.safeParse({ ...b, onde_outro: "Kwai" }).success).toBe(true);
  const d = { tipo: "pf", nome: "Ana Souza", documento: "529.982.247-25", cep: "01310-100", rua: "Rua A", numero: "1", bairro: "Centro", cidade: "SP", uf: "sp", telefone: "(11) 98888-7777", email: "a@b.com", pagamento: "pix", vencimento: 20 }; expect(dataSchema.safeParse({ ...d, vencimento: 15 }).success).toBe(false); expect(dataSchema.safeParse({ ...d, pagamento: undefined }).success).toBe(false); expect(dataSchema.safeParse(d).success).toBe(true); expect(dataSchema.safeParse({ ...d, tipo: "pj" }).success).toBe(false); expect(dataSchema.safeParse({ ...d, documento: "111.111.111-11" }).success).toBe(false);
});

it("blocos Disponível da Google Agenda viram horários, sem o que já está ocupado", () => {
  const at = (s: string) => Date.parse(`2027-01-05T${s}:00-03:00`); const w = [{ start: at("09:00"), end: at("12:30") }]; const now = Date.parse("2027-01-03T12:00:00Z"); const t = (b: any[], x: any[] = w) => windowSlots(now, SCHEDULING, x, b).flatMap((d) => d.times.map((y) => new Date(Date.parse(y) - 108e5).toISOString().slice(11, 16)));
  expect(t([])).toEqual(["09:00", "10:00", "11:00"]); expect(t([{ start: at("09:30"), end: at("10:10") }])).toEqual(["10:15", "11:15"]); expect(t([], [...w, { start: at("09:30"), end: at("11:30") }])).toEqual(["09:00", "10:00", "11:00"]);
  expect(t([], [{ start: at("00:00"), end: at("00:00") + 864e5, allDay: true }])).toEqual(["09:00", "10:00", "11:00", "13:30", "14:30", "15:30", "16:30"]); expect(windowSlots(at("08:00"), SCHEDULING, w, [])).toEqual([]);
  expect(["Disponível", "disponivel p/ cliente", "Livre"].map(isWindow)).toEqual([true, true, true]); expect(["Reunião", "Livreto", "Indisponível"].map(isWindow)).toEqual([false, false, false]);
});
