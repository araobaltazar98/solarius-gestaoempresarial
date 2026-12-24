"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { api } from "@/lib/api";
import { authClient, authError } from "@/lib/auth-client";
import { Button } from "./ui";

const In = ({ label, name, type = "text", ...p }: any) => <label className="block text-sm font-medium">{label}<input name={name} type={type} required className="field mt-1.5" {...p} /></label>;
function useForm(run: (v: Record<string, string>) => Promise<string | void>) {
  const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); setBusy(true); setError("");
    const v = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    try { const m = await run(v); if (m) setError(m); } catch (x) { setError((x as Error).message); } finally { setBusy(false); }
  };
  return { onSubmit, busy, note: error && <p role="alert" className="rounded-lg bg-bad/10 px-3 py-2 text-sm text-bad">{error}</p> as ReactNode };
}
const Submit = ({ busy, children }: { busy: boolean; children: ReactNode }) => <Button variant="primary" type="submit" loading={busy} className="w-full">{children}</Button>;

export function LoginForm() {
  const router = useRouter(); const reset = useSearchParams().get("senha") === "ok";
  const [step, setStep] = useState<"login" | "totp" | "backup">("login");
  const enter = () => { router.replace("/"); router.refresh(); };
  const f = useForm(async (v) => {
    if (step === "login") {
      const { data, error } = await authClient.signIn.email({ email: v.email, password: v.password });
      if (error) return authError(error);
      if ((data as any)?.twoFactorRedirect) { setStep("totp"); return; }
      return enter();
    }
    const code = v.code.replace(/\s/g, "");
    const { error } = step === "totp" ? await authClient.twoFactor.verifyTotp({ code }) : await authClient.twoFactor.verifyBackupCode({ code });
    if (error) return authError(error);
    enter();
  });
  return <form key={step} onSubmit={f.onSubmit} className="space-y-4">
    {reset && step === "login" && <p className="rounded-lg bg-ok/10 px-3 py-2 text-sm text-ok">Senha definida. Entre com ela.</p>}
    {f.note}
    {step === "login" ? <><In label="E-mail" name="email" type="email" autoComplete="email" autoFocus /><In label="Senha" name="password" type="password" autoComplete="current-password" /></>
      : <In label={step === "totp" ? "Código do aplicativo autenticador" : "Código de recuperação"} name="code" autoFocus autoComplete="one-time-code" inputMode={step === "totp" ? "numeric" : undefined} />}
    <Submit busy={f.busy}>{step === "login" ? "Entrar" : "Verificar"}</Submit>
    {step === "login" ? <Link href="/esqueci-senha" className="block text-center text-sm text-muted hover:text-ink">Esqueci minha senha</Link>
      : <button type="button" className="block w-full text-center text-sm text-muted hover:text-ink" onClick={() => setStep(step === "totp" ? "backup" : "totp")}>{step === "totp" ? "Usar código de recuperação" : "Usar o aplicativo autenticador"}</button>}
  </form>;
}
export function SetupForm() {
  const router = useRouter();
  const f = useForm(async (v) => {
    if (v.password !== v.again) return "As senhas não são iguais.";
    await api("/setup", { body: v });
    const { error } = await authClient.signIn.email({ email: v.email, password: v.password });
    router.replace(error ? "/login" : "/"); router.refresh();
  });
  return <form onSubmit={f.onSubmit} className="space-y-4">{f.note}<In label="Código de instalação" name="code" autoFocus autoComplete="off" /><In label="Nome da empresa" name="company" autoComplete="organization" /><In label="Seu nome" name="name" autoComplete="name" /><In label="E-mail" name="email" type="email" autoComplete="email" /><In label="Senha (mínimo de 10 caracteres)" name="password" type="password" minLength={10} autoComplete="new-password" /><In label="Repita a senha" name="again" type="password" minLength={10} autoComplete="new-password" /><label className="flex items-start gap-2.5 text-sm"><input type="checkbox" name="test_clients" value="1" defaultChecked className="mt-0.5 size-4 accent-[var(--gold)]" /><span>Incluir 4 clientes de teste para conferir o MRR<span className="block text-xs text-muted">O MRR deve mostrar R$ 7.000,00. Você remove todos com um clique.</span></span></label><Submit busy={f.busy}>Criar empresa e entrar</Submit></form>;
}
export function ForgotForm({ smtp }: { smtp: boolean }) {
  const [sent, setSent] = useState(false);
  const f = useForm(async (v) => { const { error } = await authClient.requestPasswordReset({ email: v.email, redirectTo: "/redefinir-senha" }); if (error) return authError(error); setSent(true); });
  const back = <Link href="/login" className="block text-center text-sm text-muted hover:text-ink">Voltar para o login</Link>;
  if (!smtp) return <div className="space-y-5 text-sm"><p>O envio de e-mails ainda não foi configurado nesta instalação. Peça a um proprietário ou administrador um link de nova senha: ele é gerado em <b>Equipe</b>.</p>{back}</div>;
  if (sent) return <div className="space-y-5 text-sm"><p>Se o e-mail estiver cadastrado, você receberá um link em instantes. Ele vale por 24 horas.</p>{back}</div>;
  return <form onSubmit={f.onSubmit} className="space-y-4">{f.note}<In label="E-mail" name="email" type="email" autoFocus autoComplete="email" /><Submit busy={f.busy}>Enviar link</Submit>{back}</form>;
}
export function ResetForm() {
  const sp = useSearchParams(); const router = useRouter(); const token = sp.get("token");
  const f = useForm(async (v) => { if (v.password !== v.again) return "As senhas não são iguais."; const { error } = await authClient.resetPassword({ newPassword: v.password, token: token! }); if (error) return authError(error); router.replace("/login?senha=ok"); });
  if (!token || sp.get("error")) return <div className="space-y-5 text-sm"><p>Este link é inválido ou já expirou. Peça um novo.</p><Link href="/esqueci-senha" className="text-gold-ink hover:underline">Pedir novo link</Link></div>;
  return <form onSubmit={f.onSubmit} className="space-y-4">{f.note}<In label="Nova senha (mínimo de 10 caracteres)" name="password" type="password" minLength={10} autoFocus autoComplete="new-password" /><In label="Repita a senha" name="again" type="password" minLength={10} autoComplete="new-password" /><Submit busy={f.busy}>Definir senha</Submit></form>;
}
