import { redirect } from "next/navigation";
import { SetupForm } from "@/components/auth-forms";
import { AuthShell } from "@/components/brand";
import { userCount } from "@/lib/server/auth";
export const metadata = { title: "Primeiro acesso" };
export default async function Page() {
  if (await userCount()) redirect("/login");
  return <AuthShell title="Primeiro acesso" sub="Crie a conta do proprietário. O código de instalação aparece nos registros (logs) do serviço app."><SetupForm /></AuthShell>;
}
