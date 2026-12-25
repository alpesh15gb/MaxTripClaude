import { cn } from "@/lib/format";
import { Star } from "lucide-react";
import type { ReactNode } from "react";

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton", className)} />;
}

export function Stars({ n, className }: { n: number; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-0.5 text-amber-400", className)} aria-label={`${n} star`}>
      {Array.from({ length: n }).map((_, i) => (
        <Star key={i} className="h-3.5 w-3.5 fill-current" />
      ))}
    </span>
  );
}

export function RatingPill({ rating, reviews }: { rating: number; reviews?: number }) {
  if (!rating) return null;
  const label = rating >= 4.5 ? "Excellent" : rating >= 4 ? "Very good" : rating >= 3.5 ? "Good" : "Okay";
  return (
    <span className="inline-flex items-center gap-2 text-sm">
      <span className="rounded-lg bg-emerald-600 px-1.5 py-0.5 text-xs font-bold text-white tabular">{rating.toFixed(1)}</span>
      <span className="font-semibold text-ink-800">{label}</span>
      {reviews ? <span className="text-ink-400">({reviews.toLocaleString("en-IN")})</span> : null}
    </span>
  );
}

export function EmptyState({ icon, art, title, body, action }: { icon?: ReactNode; /** A picture shown instead of the icon. */ art?: ReactNode; title: string; body?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-ink-200 bg-white px-6 py-14 text-center">
      {art ? <div className="mb-4">{art}</div> : icon && <div className="mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-brand-50 text-brand-600">{icon}</div>}
      <h3 className="text-lg font-bold text-ink-900">{title}</h3>
      {body && <p className="mt-1.5 max-w-md text-sm text-ink-500">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Stat({ label, value, sub, icon, tone = "brand" }: { label: string; value: ReactNode; sub?: ReactNode; icon?: ReactNode; tone?: "brand" | "accent" | "emerald" | "amber" | "sky" }) {
  const t = { brand: "bg-brand-50 text-brand-600", accent: "bg-accent-50 text-accent-600", emerald: "bg-emerald-50 text-emerald-600", amber: "bg-amber-50 text-amber-600", sky: "bg-sky-50 text-sky-600" }[tone];
  return (
    <div className="rounded-2xl border border-ink-100 bg-white p-5 shadow-soft">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-ink-500">{label}</p>
        {icon && <span className={cn("grid h-9 w-9 place-items-center rounded-xl", t)}>{icon}</span>}
      </div>
      <p className="mt-2 text-2xl font-extrabold tracking-tight text-ink-900 tabular">{value}</p>
      {sub && <p className="mt-1 text-xs text-ink-500">{sub}</p>}
    </div>
  );
}

export function SectionTitle({ eyebrow, title, sub, action }: { eyebrow?: string; title: ReactNode; sub?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-6 flex items-end justify-between gap-4">
      <div>
        {eyebrow && <p className="mb-1.5 text-xs font-bold uppercase tracking-[0.14em] text-accent-600">{eyebrow}</p>}
        <h2 className="text-2xl font-extrabold tracking-tight text-ink-900 sm:text-3xl">{title}</h2>
        {sub && <p className="mt-1.5 text-ink-500">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

export function Alert({ tone = "info", title, children, className }: { tone?: "info" | "warning" | "error" | "success"; title?: ReactNode; children?: ReactNode; className?: string }) {
  const t = {
    info: "border-sky-200 bg-sky-50 text-sky-900",
    warning: "border-amber-200 bg-amber-50 text-amber-900",
    error: "border-rose-200 bg-rose-50 text-rose-900",
    success: "border-emerald-200 bg-emerald-50 text-emerald-900",
  }[tone];
  return (
    <div className={cn("rounded-xl border px-4 py-3 text-sm", t, className)} role={tone === "error" ? "alert" : "status"}>
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className={cn(title ? "mt-0.5" : "", "opacity-90")}>{children}</div>}
    </div>
  );
}
