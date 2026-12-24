import "server-only";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { HttpError } from "./http";

const dir = () => path.resolve(/*turbopackIgnore: true*/ process.env.FILES_DIR ?? "./data/files");
export const MAX_BYTES = 25 * 1024 * 1024;

const TYPES: Record<string, string> = {
  pdf: "application/pdf", doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", csv: "text/csv", txt: "text/plain",
  ppt: "application/vnd.ms-powerpoint", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", zip: "application/zip", mp4: "video/mp4", mp3: "audio/mpeg", m4a: "audio/mp4",
};
export const typeOf = (name: string) => TYPES[name.split(".").pop()?.toLowerCase() ?? ""];

function resolve(p: string) {
  const full = path.resolve(/*turbopackIgnore: true*/ dir(), p);
  if (!full.startsWith(dir() + path.sep)) throw new HttpError(400, "Caminho inválido.");
  return full;
}
export async function saveFile(org: string, file: File) {
  if (!file.size) throw new HttpError(422, "O arquivo está vazio.");
  if (file.size > MAX_BYTES) throw new HttpError(413, "O arquivo passa de 25 MB.");
  const mime = typeOf(file.name);
  if (!mime) throw new HttpError(415, "Tipo de arquivo não aceito.");
  const buf = Buffer.from(await file.arrayBuffer());
  if (mime.startsWith("image/") && !isImage(buf)) throw new HttpError(415, "A imagem está corrompida ou não é uma imagem.");
  const rel = `${org}/${randomUUID()}`;
  await mkdir(/*turbopackIgnore: true*/ path.dirname(resolve(rel)), { recursive: true });
  await writeFile(/*turbopackIgnore: true*/ resolve(rel), buf, { mode: 0o600 });
  return { path: rel, mime, size: file.size };
}
const isImage = (b: Buffer) => ["89504e47", "ffd8ff", "52494646", "47494638"].some((h) => b.subarray(0, 4).toString("hex").startsWith(h));
export const loadFile = (p: string) => readFile(/*turbopackIgnore: true*/ resolve(p)).catch(() => { throw new HttpError(404, "Arquivo não encontrado no armazenamento."); });
export const dropFile = (p: string) => rm(/*turbopackIgnore: true*/ resolve(p), { force: true });

const mac = (id: string, exp: number, uid: string) => createHmac("sha256", process.env.BETTER_AUTH_SECRET + ":files").update(`${id}.${exp}.${uid}`).digest("base64url");
/** Link assinado, válido por 5 minutos e apenas para o usuário que o pediu. */
export function signLink(id: string, uid: string) {
  const exp = Math.floor(Date.now() / 1000) + 300;
  return `/api/files/${id}?exp=${exp}&sig=${mac(id, exp, uid)}`;
}
export function checkLink(id: string, uid: string, exp: number, sig: string) {
  const a = Buffer.from(mac(id, exp, uid)), b = Buffer.from(sig);
  return exp * 1000 > Date.now() && a.length === b.length && timingSafeEqual(a, b);
}
