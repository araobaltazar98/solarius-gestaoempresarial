import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
export const cn = (...v: ClassValue[]) => twMerge(clsx(v));

export const TZ = "America/Sao_Paulo";
const nBRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const nBRL0 = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const nInt = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const nPct = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });
const nDec = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const nDec2 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
const dash = "—";
export const brl = (v?: number | null) => (v == null ? dash : nBRL.format(v + 0));
export const brl0 = (v?: number | null) => (v == null ? dash : nBRL0.format(v + 0));
export const compactBrl = (v: number) => (Math.abs(v) >= 1000 ? `R$\u00a0${nDec.format(v / 1000)}\u00a0mil` : nBRL0.format(v));
export function fmt(v: number | string | null | undefined, f?: string) {
  if (v == null) return dash;
  if (typeof v === "string") return /^\d{4}-\d{2}-\d{2}$/.test(v) ? date(v) : v;
  return f === "brl" ? nBRL.format(v) : f === "pct" ? nPct.format(v) : f === "pct2" ? `${nDec2.format(v * 100)}%` : f === "months" ? `${nDec.format(v)} meses` : f === "months_h" ? `${nDec.format(v)}h` : f === "x" ? nDec2.format(v) : nInt.format(v);
}
export const date = (v?: string | null) => (v ? (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v.split("-").reverse().join("/") : new Date(v).toLocaleDateString("pt-BR", { timeZone: TZ })) : dash);
export const datetime = (v?: string | null) => (v ? new Date(v).toLocaleString("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).replace(",", "") : dash);
export const today = () => new Date().toLocaleDateString("en-CA", { timeZone: TZ });
export const addDays = (d: string, n: number) => new Date(Date.parse(d + "T12:00:00Z") + n * 86_400_000).toISOString().slice(0, 10);
export const monthLabel = (m: string) => new Date(m + "-15T12:00:00Z").toLocaleDateString("pt-BR", { month: "short", year: "2-digit", timeZone: "UTC" }).replace(/\. de |\.|(?<=[a-z]) de /g, " ").trim();
/** Brasil não tem horário de verão desde 2019: São Paulo é sempre UTC-3. */
export const toLocalInput = (v?: string | null) => (v ? new Date(Date.parse(v) - 3 * 3_600_000).toISOString().slice(0, 16) : "");
export const fromLocalInput = (v: string) => (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v) ? v + ":00-03:00" : v);
export const taxId = (v?: string | null) => (!v ? dash : v.length === 11 ? v.replace(/(.{3})(.{3})(.{3})(.{2})/, "$1.$2.$3-$4") : v.replace(/(.{2})(.{3})(.{3})(.{4})(.{2})/, "$1.$2.$3/$4-$5"));
export const bytes = (n: number) => (n > 1048576 ? `${nDec.format(n / 1048576)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
export const normalize = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export function tenure(from?: string | null, to?: string | null) {
  if (!from) return dash;
  const m = Math.max(0, Math.floor((Date.parse(to ?? today()) - Date.parse(from)) / 86_400_000 / 30.4375));
  return m < 1 ? "menos de 1 mês" : m < 12 ? `${m} ${m === 1 ? "mês" : "meses"}` : `${Math.floor(m / 12)} ${m < 24 ? "ano" : "anos"}${m % 12 ? ` e ${m % 12} ${m % 12 === 1 ? "mês" : "meses"}` : ""}`;
}
/** CSV com BOM e ";" (abre certo no Excel em português). Neutraliza fórmulas injetadas. */
export function downloadCsv(name: string, head: string[], rows: unknown[][]) {
  const cell = (v: unknown) => { let s = String(v ?? ""); if (/^[=+\-@\t\r]/.test(s) && !/^-?[\d.,]+$/.test(s)) s = "'" + s; return `"${s.replaceAll('"', '""')}"`; };
  download(name + ".csv", new Blob(["\ufeff" + [head, ...rows].map((r) => r.map(cell).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
}
export function download(name: string, blob: Blob) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export const hours = (min?: number | null) => (min == null ? dash : `${Math.floor(min / 60)}h${min % 60 ? String(Math.round(min % 60)).padStart(2, "0") : ""}`);
export const monthStart = (d = today()) => d.slice(0, 7) + "-01";
export const addMonths = (d: string, n: number) => { const [y, m] = d.split("-").map(Number); const x = new Date(Date.UTC(y, m - 1 + n, 1)); return x.toISOString().slice(0, 10); };
export const monthEnd = (d: string) => addDays(addMonths(d, 1), -1);
export const monthsIn = (from: string, to: string) => { const l: string[] = []; for (let m = monthStart(from); m <= to; m = addMonths(m, 1)) l.push(m.slice(0, 7)); return l; };
export const pct = (v?: number | null) => (v == null ? dash : nPct.format(v));

/** Cor de destaque escolhida pelo usuário, com texto legível em cima dela. */
export function accentVars(hex: string): Record<string, string> {
  const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return { "--gold": hex, "--on-gold": 1.05 / (l + 0.05) > (l + 0.05) / 0.0565 ? "#ffffff" : "#17130a" };
}
