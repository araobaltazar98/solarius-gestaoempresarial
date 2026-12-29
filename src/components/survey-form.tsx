"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Button } from "./ui";
export function SurveyForm({ token }: { token: string }) {
  const [score, setScore] = useState<number | null>(null); const [comment, setComment] = useState(""); const [state, setState] = useState<"" | "busy" | "ok">(""); const [err, setErr] = useState("");
  if (state === "ok") return <p className="text-sm">Obrigado! Sua resposta foi registrada.</p>;
  return <form className="space-y-5" onSubmit={async (e) => { e.preventDefault(); setState("busy"); setErr(""); try { await api(`/public/survey/${token}`, { body: { score, comment } }); setState("ok"); } catch (x) { setErr((x as Error).message); setState(""); } }}><div role="radiogroup" aria-label="Nota" className="grid grid-cols-6 gap-2">{Array.from({ length: 11 }, (_, i) => <button key={i} type="button" role="radio" aria-checked={score === i} onClick={() => setScore(i)} className={cn("h-11 rounded-lg border text-sm font-medium hover:bg-raised", score === i && "border-gold bg-gold text-on-gold hover:bg-gold")}>{i}</button>)}</div><p className="flex justify-between text-xs text-muted"><span>0 = de jeito nenhum</span><span>10 = com certeza</span></p><label className="block text-sm font-medium">Quer contar o motivo? (opcional)<textarea rows={4} maxLength={2000} className="field mt-1.5" value={comment} onChange={(e) => setComment(e.target.value)} /></label>{err && <p role="alert" className="text-sm text-bad">{err}</p>}<Button variant="primary" type="submit" className="w-full" disabled={score == null} loading={state === "busy"}>Enviar resposta</Button></form>;
}
