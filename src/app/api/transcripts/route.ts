import mammoth from "mammoth";
import { extractText, getDocumentProxy } from "unpdf";
import { MAX_BYTES } from "@/lib/server/files";
import { HttpError, route } from "@/lib/server/http";
export const dynamic = "force-dynamic";
/** Extrai o texto de TXT, DOCX ou PDF para revisão. Nada é gravado aqui. */
export const POST = route(async ({ req }) => {
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BYTES + 100_000) throw new HttpError(413, "O arquivo passa de 25 MB.");
  const file = (await req.formData()).get("file");
  if (!(file instanceof File) || !file.size) throw new HttpError(422, "Selecione um arquivo.");
  const ext = file.name.split(".").pop()?.toLowerCase();
  const buf = await file.arrayBuffer();
  let content = "";
  try {
    if (ext === "txt") { content = new TextDecoder("utf-8").decode(buf); if (content.includes("\uFFFD")) content = new TextDecoder("windows-1252").decode(buf); }
    else if (ext === "docx") content = (await mammoth.extractRawText({ buffer: Buffer.from(buf) })).value;
    else if (ext === "pdf") content = (await extractText(await getDocumentProxy(new Uint8Array(buf)), { mergePages: true })).text;
    else throw new HttpError(415, "Use TXT, DOCX ou PDF.");
  } catch (e) { if (e instanceof HttpError) throw e; throw new HttpError(422, "Não foi possível ler este arquivo."); }
  content = content.replaceAll("\0", "").trim();
  if (!content) throw new HttpError(422, "Nenhum texto encontrado. Se for um PDF escaneado, cole o texto manualmente.");
  return { source: ext, file_name: file.name, content };
}, { org: false });
