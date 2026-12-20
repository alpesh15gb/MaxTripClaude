const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const inr2 = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const money = (n: number) => inr.format(Math.round(n));
export const money2 = (n: number) => inr2.format(n);
export const round2 = (n: number) => Math.round(n * 100) / 100;

export function minutesToDuration(mins: number) {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h ? `${h}h ${m.toString().padStart(2, "0")}m` : `${m}m`;
}

/** "2026-12-24" -> Date at local midnight without timezone drift */
export function parseDay(s: string) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}
export function toDay(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
export function addDays(d: Date, n: number) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}
/** Formats a date; text that isn't a valid date is shown as it is instead of throwing. */
export const fmtDate = (d: Date | string, opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }) => {
  const x = typeof d === "string" ? (/^\d{4}-\d{2}-\d{2}$/.test(d) ? parseDay(d) : new Date(d)) : d;
  if (!(x instanceof Date) || Number.isNaN(x.getTime())) return typeof d === "string" ? d : "";
  return new Intl.DateTimeFormat("en-IN", opts).format(x);
};
export const fmtDateTime = (d: Date | string) => {
  const x = new Date(d);
  if (Number.isNaN(x.getTime())) return typeof d === "string" ? d : "";
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(x);
};
export const fmtTime = (iso: string) => iso.slice(11, 16);

export function nightsBetween(a: string, b: string) {
  return Math.max(1, Math.round((parseDay(b).getTime() - parseDay(a).getTime()) / 86400000));
}

export function timeAgo(d: Date | string) {
  const s = Math.floor((Date.now() - new Date(d).getTime()) / 1000);
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} hr ago`;
  const days = Math.floor(h / 24);
  return `${days} day${days > 1 ? "s" : ""} ago`;
}

export function safeJson<T>(s: string | null | undefined, fallback: T): T {
  if (!s) return fallback;
  try {
    return JSON.parse(s) as T;
  } catch {
    return fallback;
  }
}

export function cn(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

/** "Terminal 3", "T3", "3" or "terminal 1D" all become the bare terminal name ("3", "1D"). */
export const terminalName = (t?: string | null) => (t ?? "").trim().replace(/^(?:terminal|term\.?)\s*/i, "").replace(/^T(?=\s*[\dA-Z])/i, "").trim();
/** "Terminal 3" for display, or "" when there's no terminal. */
export const terminalLabel = (t?: string | null) => (terminalName(t) ? `Terminal ${terminalName(t)}` : "");
