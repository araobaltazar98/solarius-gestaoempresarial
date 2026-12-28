"use client";
import * as Pop from "@radix-ui/react-popover";
import { Info } from "lucide-react";
import type { ReactNode } from "react";
import { GLOSSARY } from "@/lib/glossary";
/** Palavra técnica com o "i" ao lado. Abre com toque, porque no celular não existe passar o mouse. */
export const Term = ({ k, name, children }: { k: string; name?: string; children: ReactNode }) => <span className="inline-flex items-center gap-1">{children}<Pop.Root><Pop.Trigger aria-label={`O que é ${name ?? (typeof children === "string" ? children : "isto")}?`} className="-m-1.5 inline-grid size-8 shrink-0 place-items-center rounded-full text-gold-ink hover:bg-raised"><Info className="size-4" /></Pop.Trigger><Pop.Portal><Pop.Content sideOffset={4} collisionPadding={16} className="anim-fade z-[70] max-w-72 rounded-xl border bg-panel p-4 text-sm leading-relaxed font-normal text-ink shadow-xl">{GLOSSARY[k]}<Pop.Arrow className="fill-[var(--line)]" /></Pop.Content></Pop.Portal></Pop.Root></span>;
