import Link from "next/link";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui";
import { cn } from "@/lib/format";
import { STATUS_LABEL, STATUS_TONE } from "@/lib/booking/types";

export function PageHeader({ title, sub, action, eyebrow }: { title: ReactNode; sub?: ReactNode; action?: ReactNode; eyebrow?: string }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:mb-8 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && <p className="mb-1 text-xs font-bold uppercase tracking-[0.14em] text-brand-600">{eyebrow}</p>}
        <h1 className="text-2xl font-extrabold tracking-tight text-ink-900 sm:text-[28px]">{title}</h1>
        {sub && <p className="mt-1 text-sm text-ink-500 sm:text-[15px]">{sub}</p>}
      </div>
      {action && <div className="flex shrink-0 flex-wrap items-center gap-2">{action}</div>}
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  return (
    <Badge tone={STATUS_TONE[status] ?? "neutral"} dot className="whitespace-nowrap">
      {STATUS_LABEL[status] ?? status}
    </Badge>
  );
}

export function Tabs({ tabs, active }: { tabs: { key: string; label: string; href: string; count?: number }[]; active: string }) {
  return (
    <div className="mb-5 flex gap-1 overflow-x-auto rounded-2xl border border-ink-100 bg-white p-1 shadow-soft scrollbar-none sm:inline-flex">
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          aria-current={t.key === active ? "page" : undefined}
          className={cn(
            "inline-flex h-10 shrink-0 items-center gap-2 rounded-xl px-4 text-sm font-semibold transition",
            t.key === active ? "bg-ink-900 text-white" : "text-ink-600 hover:bg-ink-50 hover:text-ink-900",
          )}
        >
          {t.label}
          {t.count != null && (
            <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold tabular", t.key === active ? "bg-white/20 text-white" : "bg-ink-100 text-ink-600")}>{t.count}</span>
          )}
        </Link>
      ))}
    </div>
  );
}

/** Responsive table wrapper: horizontal scroll on small screens, clean header row. */
export function Table({ head, children, className }: { head: ReactNode[]; children: ReactNode; className?: string }) {
  return (
    <div className={cn("relative overflow-x-auto", className)}>
      <table className="w-full min-w-[720px] text-left text-sm">
        <thead>
          <tr className="border-b border-ink-100 bg-ink-50/60 text-[11px] font-bold uppercase tracking-wide text-ink-500">
            {head.map((h, i) => (
              <th key={i} scope="col" className="whitespace-nowrap px-4 py-3 first:pl-5 last:pr-5">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-100">{children}</tbody>
      </table>
    </div>
  );
}

export function Td({ children, className }: { children?: ReactNode; className?: string }) {
  return <td className={cn(!className?.includes("whitespace-") && "whitespace-nowrap", "px-4 py-3.5 align-middle first:pl-5 last:pr-5", className)}>{children}</td>;
}

export function Avatar({ name, className }: { name: string; className?: string }) {
  const initials = name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  const hues = ["from-brand-400 to-brand-600", "from-accent-300 to-accent-500", "from-emerald-400 to-emerald-600", "from-sky-400 to-sky-600", "from-rose-400 to-rose-600", "from-amber-300 to-amber-500"];
  const h = hues[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % hues.length];
  return <span className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-full bg-gradient-to-br text-[11px] font-bold text-white", h, className)}>{initials || "?"}</span>;
}
