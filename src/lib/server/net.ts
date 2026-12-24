import "server-only";
import { lookup } from "node:dns";
import { request } from "node:https";
import { isIP } from "node:net";
import { HttpError } from "./http";

export function isPrivate(ip: string): boolean {
  if (isIP(ip) === 6) { const v = ip.toLowerCase(); if (v.startsWith("::ffff:")) { const m = v.slice(7); return isIP(m) === 4 ? isPrivate(m) : true; } return v === "::1" || v === "::" || /^(fc|fd|fe[89ab]|ff|64:ff9b|2002)/.test(v); }
  const [a, b] = ip.split(".").map(Number);
  return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && (b === 168 || b === 0)) || (a === 100 && b >= 64 && b < 128) || (a === 198 && (b === 18 || b === 19));
}
export function assertPublicUrl(raw: string) {
  let u: URL; try { u = new URL(raw); } catch { throw new HttpError(422, "Endereço inválido."); }
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (u.protocol !== "https:" || u.username || u.password || (isIP(host) && isPrivate(host)) || /(^|\.)(localhost|local|internal)$/i.test(host) || (!isIP(host) && !host.includes("."))) throw new HttpError(422, "Use um endereço https:// público.");
  return u;
}
/** POST para endereço informado pelo usuário. O IP é conferido no momento da conexão (evita acesso à rede interna) e redirecionamentos não são seguidos. */
export function postPublic(raw: string, body: string, headers: Record<string, string>): Promise<number> {
  const u = assertPublicUrl(raw);
  return new Promise((ok, fail) => {
    const req = request(u, { method: "POST", headers: { ...headers, "content-type": "application/json", "content-length": Buffer.byteLength(body) }, timeout: 10_000,
      lookup: (h, o, cb: any) => lookup(h, { ...o, all: true }, (e, list: any) => { if (e) return cb(e); const good = list.filter((x: any) => !isPrivate(x.address)); if (!good.length) return cb(new Error("Endereço interno não permitido.")); return (o as any).all ? cb(null, good) : cb(null, good[0].address, good[0].family); }) },
      (res) => { res.resume(); res.on("end", () => ok(res.statusCode ?? 0)); });
    req.on("timeout", () => req.destroy(new Error("Tempo esgotado."))); req.on("error", fail); req.end(body);
  });
}
