import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Shell } from "@/components/shell";
import { getSession, userCount } from "@/lib/server/auth";
export default async function Layout({ children }: { children: React.ReactNode }) {
  if (!(await getSession(await headers()))) redirect((await userCount()) ? "/login" : "/setup");
  return <Shell>{children}</Shell>;
}
