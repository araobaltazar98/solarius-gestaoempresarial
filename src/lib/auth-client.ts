"use client";
import { twoFactorClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
export const authClient = createAuthClient({ basePath: "/api/auth", plugins: [twoFactorClient()] });
const msgs: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "E-mail ou senha incorretos.", INVALID_PASSWORD: "Senha incorreta.", INVALID_CODE: "Código incorreto.", INVALID_BACKUP_CODE: "Código de recuperação incorreto.", INVALID_TOKEN: "Link inválido ou expirado. Peça um novo.",
  PASSWORD_TOO_SHORT: "A senha precisa de ao menos 10 caracteres.", PASSWORD_TOO_LONG: "Senha longa demais.", INVALID_TWO_FACTOR_COOKIE: "A verificação expirou. Entre novamente.", TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE: "Muitas tentativas. Entre novamente.",
};
export const authError = (e: { code?: string; status?: number } | null) => (e?.status === 429 ? "Muitas tentativas. Aguarde um minuto e tente de novo." : msgs[e?.code ?? ""] ?? "Não foi possível concluir. Tente novamente.");
