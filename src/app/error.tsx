"use client";
import { Failure } from "@/components/ui";
export default function Err({ error, reset }: { error: Error; reset: () => void }) { console.error(error); return <Failure error={new Error("Algo falhou nesta tela. Seus dados salvos não foram afetados.")} retry={reset} />; }
