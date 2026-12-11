import { cn } from "@/lib/format";
import type { ReactNode } from "react";

export type Tone = "neutral" | "positive" | "negative" | "attention" | "brand" | "accent" | "info";
const tones: Record<Tone, string> = {
  neutral: "bg-ink-100 text-ink-700",
  positive: "bg-emerald-50 text-emerald-700 ring-emerald-600/15",
  negative: "bg-rose-50 text-rose-700 ring-rose-600/15",
  attention: "bg-amber-50 text-amber-800 ring-amber-600/20",
  brand: "bg-brand-50 text-brand-700 ring-brand-600/15",
  accent: "bg-accent-50 text-accent-700 ring-accent-600/15",
  info: "bg-sky-50 text-sky-700 ring-sky-600/15",
};
export function Badge({ tone = "neutral", children, className, dot }: { tone?: Tone; children: ReactNode; className?: string; dot?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ring-transparent", tones[tone], className)}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}
