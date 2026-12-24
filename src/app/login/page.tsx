import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LoginForm } from "@/components/auth-forms";
import { AuthShell } from "@/components/brand";
import { getSession, userCount } from "@/lib/server/auth";
export const metadata = { title: "Entrar" };
export default async function Page() {
  if (!(await userCount())) redirect("/setup");
  if (await getSession(await headers())) redirect("/");
  return <AuthShell title="Entrar" sub="Acesse sua operação."><Suspense><LoginForm /></Suspense></AuthShell>;
}
