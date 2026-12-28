import { withSystem } from "@/lib/server/db";
import { toResponse } from "@/lib/server/http";
import { byToken } from "@/lib/server/journey";
export const dynamic = "force-dynamic";
const get = async (url: string) => {
  try { const r = await fetch(url, { headers: { accept: "application/json", "user-agent": "Mozilla/5.0 (compatible; GestaoAraoBaltazar/1.0; +https://gestao.araobaltazar.com.br)" }, signal: AbortSignal.timeout(8000) }); if (r.ok) return await r.json(); console.error("busca:", new URL(url).host, r.status); }
  catch (e) { console.error("busca:", new URL(url).host, (e as Error).name, (e as any).cause?.code ?? ""); } return null;
};
const base = (b: string) => process.env.CNPJ_BASE_URL ?? b; const s = (v: unknown) => String(v ?? "").trim();
async function byCep(c: string): Promise<Record<string, string>> {
  const j: any = await get(`${process.env.CEP_BASE_URL ?? "https://viacep.com.br"}/ws/${c}/json/`); if (!j || j.erro) return {};
  return Object.fromEntries(Object.entries({ rua: s(j.logradouro), bairro: s(j.bairro), cidade: s(j.localidade), uf: s(j.uf) }).filter(([, v]) => v));
}
/** Três fontes públicas ao mesmo tempo: cada uma fica fora do ar ou limita acessos de vez em quando, e nem todas trazem a rua. */
async function byCnpj(c: string): Promise<Record<string, string>> {
  const [a, b, d] = await Promise.all([get(`${base("https://brasilapi.com.br")}/api/cnpj/v1/${c}`), get(`${base("https://minhareceita.org")}/${c}`), get(`${base("https://publica.cnpj.ws")}/cnpj/${c}`)]) as any[]; const e = d?.estabelecimento;
  const l = [e && { razao_social: s(d.razao_social), cep: s(e.cep), rua: [s(e.tipo_logradouro), s(e.logradouro)].filter(Boolean).join(" "), numero: s(e.numero), complemento: s(e.complemento), bairro: s(e.bairro), cidade: s(e.cidade?.nome), uf: s(e.estado?.sigla), situacao: s(e.situacao_cadastral) },
    ...[a, b].map((x) => x?.razao_social && { razao_social: s(x.razao_social), cep: s(x.cep), rua: [s(x.descricao_tipo_de_logradouro), s(x.logradouro)].filter(Boolean).join(" "), numero: s(x.numero), complemento: s(x.complemento), bairro: s(x.bairro), cidade: s(x.municipio), uf: s(x.uf), situacao: s(x.descricao_situacao_cadastral) })].filter(Boolean) as Record<string, string>[];
  if (!l.length) return {}; const out: Record<string, string> = {}; for (const x of l) for (const [k, v] of Object.entries(x)) if (v && !v.includes("***") && !out[k]) out[k] = v;
  if (out.cep) { out.cep = out.cep.replace(/\D/g, "").padStart(8, "0"); Object.assign(out, await byCep(out.cep)); /* o CEP devolve os nomes com acento */ }
  return out;
}
/** Preenche o endereço pelo CEP e a empresa pelo CNPJ. Se nada responder, o cliente digita. */
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  try {
    await withSystem(async (q) => byToken(q, (await params).token)); const sp = new URL(req.url).searchParams; const cep = s(sp.get("cep")).replace(/\D/g, ""), cnpj = s(sp.get("cnpj")).replace(/\W/g, "").toUpperCase();
    return Response.json(cep.length === 8 ? await byCep(cep) : /^[0-9A-Z]{14}$/.test(cnpj) ? await byCnpj(cnpj) : {});
  } catch (e) { return toResponse(e); }
}
