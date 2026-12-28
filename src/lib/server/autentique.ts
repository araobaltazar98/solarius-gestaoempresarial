import "server-only";
import { HttpError } from "./http";
const url = () => process.env.AUTENTIQUE_BASE_URL ?? "https://api.autentique.com.br/v2/graphql";
async function send(token: string, body: BodyInit, json: boolean) {
  const r = await fetch(url(), { method: "POST", headers: { authorization: `Bearer ${token}`, ...(json && { "content-type": "application/json" }) }, body, signal: AbortSignal.timeout(40_000) }).catch(() => { throw new HttpError(502, "A Autentique não respondeu. Tente novamente."); });
  if (r.status === 401 || r.status === 403) throw new HttpError(422, "A Autentique recusou a chave de API.");
  const j: any = await r.json().catch(() => ({}));
  if (j.errors?.length || !j.data) { const e = j.errors?.[0]; const v = e?.extensions?.validation; const detail = v ? Object.values(v).flat().join(", ") : e?.message; if (/unauth/i.test(detail ?? "")) throw new HttpError(422, "A Autentique recusou a chave de API."); throw new HttpError(422, `Autentique: ${detail ?? "erro " + r.status}`); }
  return j.data;
}
const gql = (token: string, query: string, variables: unknown = {}) => send(token, JSON.stringify({ query, variables }), true);
export async function autentiqueMe(token: string) { const { me } = await gql(token, "query { me { id name email } }"); if (!me?.email) throw new HttpError(422, "A Autentique recusou a chave de API."); return { name: me.name as string, email: String(me.email).toLowerCase() }; }

const linkFor = (token: string, id: string) => gql(token, "mutation($id: UUID!) { createLinkToSignature(public_id: $id) { short_link } }", { id }).then((r) => (/^https:\/\//.test(r.createLinkToSignature?.short_link ?? "") ? (r.createLinkToSignature.short_link as string) : null)).catch((e) => { console.error("link autentique:", e.message); return null; });
/** Se o link não veio no envio, busca de novo para o cliente não ficar sem o botão. */
export async function signatureLink(token: string, id: string, client: string) { const { document: d } = await gql(token, "query($id: UUID!) { document(id: $id) { signatures { public_id email action { name } } } }", { id }); const s = d?.signatures?.find((x: any) => x.action && x.email?.toLowerCase() === client); return s ? linkFor(token, s.public_id) : null; }
/** Cria o documento e devolve o link de assinatura do cliente. A Autentique avisa cada signatário por e-mail. */
export async function createDocument(token: string, o: { name: string; pdf: Buffer; client: string; owner: string | null; message: string; sandbox: boolean }) {
  const signers = [{ email: o.client, action: "SIGN" }, ...(o.owner && o.owner !== o.client ? [{ email: o.owner, action: "SIGN" }] : [])];
  const query = `mutation Criar($document: DocumentInput!, $signers: [SignerInput!]!, $file: Upload!) { createDocument(${o.sandbox ? "sandbox: true, " : ""}document: $document, signers: $signers, file: $file) { id signatures { public_id email action { name } link { short_link } } } }`;
  const f = new FormData(); f.set("operations", JSON.stringify({ query, variables: { document: { name: o.name, message: o.message, reminder: "DAILY" }, signers, file: null } })); f.set("map", JSON.stringify({ file: ["variables.file"] })); f.set("file", new File([new Uint8Array(o.pdf)], "contrato.pdf", { type: "application/pdf" }));
  const { createDocument: d } = await send(token, f, false); const s = d.signatures?.find((x: any) => x.action && x.email?.toLowerCase() === o.client);
  let link = s?.link?.short_link ?? null;
  if (!link && s) link = await linkFor(token, s.public_id);
  return { id: d.id as string, link: /^https:\/\//.test(link ?? "") ? (link as string) : null };
}
export const signAsOwner = (token: string, id: string) => gql(token, "mutation($id: UUID!) { signDocument(id: $id) }", { id });
export async function documentStatus(token: string, id: string, client: string, owner: string | null) {
  const { document: d } = await gql(token, "query($id: UUID!) { document(id: $id) { id signatures { public_id email action { name } signed { created_at } rejected { created_at } } } }", { id }); if (!d) return null;
  const of = (e: string | null) => d.signatures?.find((x: any) => x.action && x.email?.toLowerCase() === e); const c = of(client);
  return { signed: Boolean(c?.signed), rejected: Boolean(c?.rejected), owner: Boolean(of(owner)?.signed) };
}
