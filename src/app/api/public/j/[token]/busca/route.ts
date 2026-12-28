import { withSystem } from "@/lib/server/db";
import { toResponse } from "@/lib/server/http";
import { byToken } from "@/lib/server/journey";
export const dynamic = "force-dynamic";
const get = async (url: string) => { const r = await fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(6000) }).catch(() => null); return r?.ok ? r.json().catch(() => null) : null; };
/** Preenche o endereço pelo CEP (ViaCEP) e a empresa pelo CNPJ (BrasilAPI). Se falhar, o cliente digita. */
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  try {
    await withSystem(async (q) => byToken(q, (await params).token)); const sp = new URL(req.url).searchParams; const cep = (sp.get("cep") ?? "").replace(/\D/g, ""), cnpj = (sp.get("cnpj") ?? "").replace(/\W/g, "").toUpperCase(); let out = {};
    const byCep = async (c: string) => { const j: any = await get(`${process.env.CEP_BASE_URL ?? "https://viacep.com.br"}/ws/${c}/json/`); return j && !j.erro ? Object.fromEntries(Object.entries({ rua: j.logradouro, bairro: j.bairro, cidade: j.localidade, uf: j.uf }).filter(([, v]) => v)) : {}; };
    if (cep.length === 8) out = await byCep(cep);
    else if (/^[0-9A-Z]{14}$/.test(cnpj)) { const j: any = await get(`${process.env.CNPJ_BASE_URL ?? "https://brasilapi.com.br"}/api/cnpj/v1/${cnpj}`); if (j?.razao_social) { const c = String(j.cep ?? "").replace(/\D/g, "").padStart(8, "0"); /* o CEP devolve os nomes com acento */ out = { razao_social: j.razao_social, cep: c, rua: [j.descricao_tipo_de_logradouro, j.logradouro].filter(Boolean).join(" "), numero: j.numero, complemento: j.complemento, bairro: j.bairro, cidade: j.municipio, uf: j.uf, ...(await byCep(c)) }; } }
    return Response.json(Object.fromEntries(Object.entries(out).filter(([, v]) => v)));
  } catch (e) { return toResponse(e); }
}
