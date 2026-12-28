import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { betterAuth } from "better-auth";
import { twoFactor } from "better-auth/plugins";
import { authPool } from "./db";
import { sendMail } from "./mail";

// Global: cada rota tem sua cópia deste módulo, mas a instância de auth é única.
type Box = { url?: string };
const gc = globalThis as unknown as { _linkBox?: AsyncLocalStorage<Box> };
const capture = (gc._linkBox ??= new AsyncLocalStorage<Box>());

function create() {
  return betterAuth({
    appName: "Arão Baltazar",
    baseURL: process.env.APP_URL ?? "http://localhost:3000",
    secret: process.env.BETTER_AUTH_SECRET,
    database: authPool(),
    trustedOrigins: [process.env.APP_URL ?? "http://localhost:3000"],
    telemetry: { enabled: false },
    // Não existe cadastro público: contas nascem no primeiro acesso ou pela tela Equipe.
    disabledPaths: ["/sign-up/email", "/change-email", "/delete-user"],
    emailAndPassword: {
      enabled: true,
      autoSignIn: false,
      minPasswordLength: 10,
      maxPasswordLength: 128,
      resetPasswordTokenExpiresIn: 60 * 60 * 24,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => {
        const c = capture.getStore();
        if (c) { c.url = url; return; }
        await sendMail(user.email, "Arão Baltazar: definir nova senha", `Olá, ${user.name}.\n\nUse este link para definir sua senha (válido por 24 horas):\n${url}\n\nSe você não pediu, ignore esta mensagem.`)
          .catch((e) => console.error("smtp:", e.message));
      },
    },
    session: { expiresIn: 60 * 60 * 24 * 7, updateAge: 60 * 60 * 24 },
    rateLimit: { enabled: process.env.DISABLE_RATE_LIMIT !== "1", storage: "database", window: 60, max: 120, customRules: { "/sign-in/email": { window: 60, max: 8 }, "/request-password-reset": { window: 300, max: 4 }, "/two-factor/*": { window: 60, max: 8 } } },
    advanced: { database: { generateId: "uuid" }, cookiePrefix: "solarius", useSecureCookies: (process.env.APP_URL ?? "").startsWith("https") },
    plugins: [twoFactor({ issuer: "Arão Baltazar" })],
  });
}
const g = globalThis as unknown as { _ba?: ReturnType<typeof create> };
export const auth = () => (g._ba ??= create());

export const getSession = (headers: Headers) => auth().api.getSession({ headers });

export const userCount = async () => Number((await authPool().query(`select count(*) n from "user"`)).rows[0].n);

/** Gera o link de definição de senha sem enviar e-mail (para copiar e entregar à pessoa). */
export async function passwordLink(email: string) {
  const box: { url?: string } = {};
  await capture.run(box, () => auth().api.requestPasswordReset({ body: { email, redirectTo: "/redefinir-senha" } }));
  if (!box.url) throw new Error("Não foi possível gerar o link.");
  return box.url;
}
