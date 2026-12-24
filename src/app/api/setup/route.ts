import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { auth, userCount } from "@/lib/server/auth";
import { authPool, withUser } from "@/lib/server/db";
import { assertOrigin, HttpError, toResponse } from "@/lib/server/http";
export const dynamic = "force-dynamic";

const body = z.object({ code: z.string().trim(), name: z.string().trim().min(2, "Informe seu nome.").max(120), email: z.email("E-mail inválido."), password: z.string().min(10, "A senha precisa de ao menos 10 caracteres.").max(128), test_clients: z.string().optional(), company: z.string().trim().min(2, "Informe o nome da empresa.").max(120) });
let fails = 0, until = 0;

/** Primeiro acesso: cria o proprietário e a empresa. Só funciona enquanto não existe nenhum usuário. */
export async function POST(req: Request) {
  const lock = await authPool().connect();
  try {
    assertOrigin(req);
    if (Date.now() < until) throw new HttpError(429, "Muitas tentativas. Aguarde um minuto.");
    const v = body.parse(await req.json());
    const a = Buffer.from(v.code.toUpperCase()), b = Buffer.from((process.env.SETUP_CODE ?? "").toUpperCase());
    if (!b.length || a.length !== b.length || !timingSafeEqual(a, b)) {
      if (++fails >= 5) { fails = 0; until = Date.now() + 60_000; }
      throw new HttpError(403, "Código de instalação incorreto.");
    }
    await lock.query("select pg_advisory_lock(4242)");
    if (await userCount()) throw new HttpError(409, "A instalação já foi concluída. Entre com seu e-mail.");
    const { user } = await auth().api.signUpEmail({ body: { name: v.name, email: v.email, password: v.password } });
    try { await withUser(user.id, async (q) => { const [o] = await q("select create_organization($1) id", [v.company]); if (v.test_clients) await q("select create_test_clients($1)", [o.id]); }); }
    catch (e) { await authPool().query(`delete from "user" where id = $1`, [user.id]); throw e; }
    return Response.json({ ok: true });
  } catch (e) { return toResponse(e); }
  finally { await lock.query("select pg_advisory_unlock_all()").catch(() => {}); lock.release(); }
}
