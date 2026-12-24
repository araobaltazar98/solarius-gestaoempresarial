import { ForgotForm } from "@/components/auth-forms";
import { AuthShell } from "@/components/brand";
import { smtpReady } from "@/lib/server/mail";
export const metadata = { title: "Recuperar senha" };
export default function Page() { return <AuthShell title="Recuperar senha"><ForgotForm smtp={smtpReady()} /></AuthShell>; }
