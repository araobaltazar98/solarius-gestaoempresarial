import { Suspense } from "react";
import { ResetForm } from "@/components/auth-forms";
import { AuthShell } from "@/components/brand";
export const metadata = { title: "Definir senha" };
export default function Page() { return <AuthShell title="Definir senha"><Suspense><ResetForm /></Suspense></AuthShell>; }
