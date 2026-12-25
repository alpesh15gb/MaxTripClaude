import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, BedDouble, Car, ChevronLeft, ChevronRight, Plane, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui";
import { cn } from "@/lib/format";
import { STATUS_LABEL, STATUS_TONE } from "@/lib/booking/types";
import { PRODUCT_TINT, STAGES, STAGE_LABEL, stageRank } from "@/lib/admin/constants";

export function PageHeader({ title, sub, actions, back }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode; back?: { href: string; label: string } }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {back && (
          <Link href={back.href} className="mb-2 inline-flex items-center gap-1 text-sm font-medium text-ink-500 hover:text-brand-600">
            <ChevronLeft className="h-4 w-4" />
            {back.label}
          </Link>
        )}
        <h1 className="text-2xl font-extrabold tracking-tight text-ink-900">{title}</h1>
        {sub && <p className="mt-1 text-sm text-ink-500">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function ProductIcon({ product, className, size = "md" }: { product: string; className?: string; size?: "sm" | "md" }) {
  const Icon = product === "FLIGHT" ? Plane : product === "HOTEL" ? BedDouble : product === "CAB" ? Car : ShieldCheck;
  return (
    <span className={cn("grid shrink-0 place-items-center rounded-xl", size === "sm" ? "h-7 w-7" : "h-9 w-9", PRODUCT_TINT[product] ?? "bg-ink-100 text-ink-500", className)} aria-label={product.toLowerCase()}>
      <Icon className={size === "sm" ? "h-3.5 w-3.5" : "h-[18px] w-[18px]"} />
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  return (
    <Badge tone={STATUS_TONE[status] ?? "neutral"} dot className="whitespace-nowrap">
      {STATUS_LABEL[status] ?? status}
    </Badge>
  );
}

export function Panel({ title, sub, action, children, className, bodyClass }: { title?: ReactNode; sub?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; bodyClass?: string }) {
  return (
    <section className={cn("min-w-0 rounded-2xl border border-ink-100 bg-white shadow-soft", className)}>
      {title && (
        <div className="flex items-start justify-between gap-3 px-5 pb-1 pt-4">
          <div>
            <h2 className="text-[15px] font-bold text-ink-900">{title}</h2>
            {sub && <p className="mt-0.5 text-xs text-ink-500">{sub}</p>}
          </div>
          {action}
        </div>
      )}
      <div className={cn(title ? "p-5 pt-3" : "p-5", bodyClass)}>{children}</div>
    </section>
  );
}

export function Kpi({ label, value, sub, delta, icon, invert }: { label: string; value: ReactNode; sub?: ReactNode; delta?: number | null; icon?: ReactNode; invert?: boolean }) {
  const good = delta != null && (invert ? delta < 0 : delta > 0);
  return (
    <div className="rounded-2xl border border-ink-100 bg-white p-4 shadow-soft sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[13px] font-medium text-ink-500">{label}</p>
        {icon && <span className="grid h-8 w-8 place-items-center rounded-lg bg-ink-50 text-ink-500">{icon}</span>}
      </div>
      <p className="mt-2 text-xl font-extrabold tracking-tight text-ink-900 tabular sm:text-2xl">{value}</p>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        {delta != null && Number.isFinite(delta) && (
          <span className={cn("inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-semibold tabular", good ? "bg-emerald-50 text-emerald-700" : delta === 0 ? "bg-ink-100 text-ink-600" : "bg-rose-50 text-rose-700")}>
            {delta >= 0 ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
            {Math.abs(delta) > 999 ? "999+" : Math.abs(delta).toFixed(Math.abs(delta) >= 10 ? 0 : 1)}%
          </span>
        )}
        {sub && <span className="text-ink-500">{sub}</span>}
      </div>
    </div>
  );
}

/* ---------------- Tables ---------------- */

export function Table({ children, className, minWidth = 860, fixed }: { children: ReactNode; className?: string; minWidth?: number; fixed?: boolean }) {
  return (
    <div className={cn("overflow-hidden rounded-2xl border border-ink-100 bg-white shadow-soft", className)}>
      <div className="relative max-h-[72vh] overflow-auto">
        <table className={cn("w-full border-separate border-spacing-0 text-sm", fixed && "table-fixed")} style={{ minWidth }}>
          {children}
        </table>
      </div>
    </div>
  );
}
export function Th({ children, className, right }: { children?: ReactNode; className?: string; right?: boolean }) {
  return (
    <th
      scope="col"
      className={cn(
        "sticky top-0 z-10 whitespace-nowrap border-b border-ink-100 bg-ink-50/95 px-4 py-3 text-left text-[11px] font-bold uppercase tracking-wider text-ink-500 backdrop-blur first:pl-5 last:pr-5",
        right && "text-right",
        className,
      )}
    >
      {children}
    </th>
  );
}
export function Td({ children, className, right }: { children?: ReactNode; className?: string; right?: boolean }) {
  return <td className={cn("border-b border-ink-100/80 px-4 py-3 align-middle first:pl-5 last:pr-5 group-last:border-0", right && "whitespace-nowrap text-right tabular", className)}>{children}</td>;
}
export function Tr({ children, className }: { children: ReactNode; className?: string }) {
  return <tr className={cn("group transition-colors hover:bg-brand-50/40", className)}>{children}</tr>;
}

export function hrefWith(base: string, sp: Record<string, string | undefined>, patch: Record<string, string | undefined>) {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...sp, ...patch })) if (v) u.set(k, v);
  const s = u.toString();
  return s ? `${base}?${s}` : base;
}

export function Pagination({ base, sp, page, pageSize, total }: { base: string; sp: Record<string, string | undefined>; page: number; pageSize: number; total: number }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total === 0) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  const btn = "inline-flex h-10 items-center gap-1 rounded-xl border border-ink-200 bg-white px-3 text-sm font-semibold text-ink-700 hover:bg-ink-50";
  const nums: number[] = [];
  for (let i = Math.max(1, page - 2); i <= Math.min(pages, page + 2); i++) nums.push(i);
  return (
    <nav className="mt-4 flex flex-col items-center justify-between gap-3 sm:flex-row" aria-label="Pagination">
      <p className="text-sm text-ink-500 tabular">
        Showing <span className="font-semibold text-ink-800">{from.toLocaleString("en-IN")}–{to.toLocaleString("en-IN")}</span> of{" "}
        <span className="font-semibold text-ink-800">{total.toLocaleString("en-IN")}</span>
      </p>
      <div className="flex items-center gap-1.5">
        {page > 1 ? (
          <Link className={btn} href={hrefWith(base, sp, { page: String(page - 1) })}>
            <ChevronLeft className="h-4 w-4" /> Prev
          </Link>
        ) : (
          <span className={cn(btn, "pointer-events-none opacity-40")}>
            <ChevronLeft className="h-4 w-4" /> Prev
          </span>
        )}
        {nums.map((n) => (
          <Link
            key={n}
            href={hrefWith(base, sp, { page: n === 1 ? undefined : String(n) })}
            aria-current={n === page ? "page" : undefined}
            className={cn("hidden h-10 min-w-10 place-items-center rounded-xl px-2 text-sm font-semibold tabular sm:grid", n === page ? "bg-ink-900 text-white" : "text-ink-600 hover:bg-ink-100")}
          >
            {n}
          </Link>
        ))}
        {page < pages ? (
          <Link className={btn} href={hrefWith(base, sp, { page: String(page + 1) })}>
            Next <ChevronRight className="h-4 w-4" />
          </Link>
        ) : (
          <span className={cn(btn, "pointer-events-none opacity-40")}>
            Next <ChevronRight className="h-4 w-4" />
          </span>
        )}
      </div>
    </nav>
  );
}

/** Six dots showing how far a shopper got through the funnel. */
export function StageDots({ stage, completed }: { stage: string; completed?: boolean }) {
  const r = completed ? STAGES.length - 1 : stageRank(stage);
  return (
    <span className="inline-flex items-center gap-1" aria-label={`Reached: ${STAGE_LABEL[stage] ?? stage}`} title={STAGE_LABEL[stage] ?? stage}>
      {STAGES.map((s, i) => (
        <span
          key={s}
          className={cn(
            "h-1.5 rounded-full transition-all",
            i === r ? "w-4" : "w-1.5",
            completed ? "bg-emerald-500" : i < r ? "bg-brand-400" : i === r ? "bg-accent-500" : "bg-ink-200",
          )}
        />
      ))}
    </span>
  );
}

export function Dl({ items, cols = 2 }: { items: [ReactNode, ReactNode][]; cols?: 1 | 2 | 3 }) {
  return (
    <dl className={cn("grid gap-x-6 gap-y-3.5", cols === 2 && "sm:grid-cols-2", cols === 3 && "sm:grid-cols-3")}>
      {items.map(([k, v], i) => (
        <div key={i} className="min-w-0">
          <dt className="text-xs font-medium text-ink-500">{k}</dt>
          <dd className="mt-0.5 break-words text-sm font-semibold text-ink-900">{v ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Empty({ icon, title, body, action }: { icon?: ReactNode; title: string; body?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      {icon && <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-brand-50 text-brand-600">{icon}</div>}
      <p className="text-base font-bold text-ink-900">{title}</p>
      {body && <p className="mt-1 max-w-sm text-sm text-ink-500">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Progress({ value, max, className }: { value: number; max: number; className?: string }) {
  const p = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-ink-100", className)} role="progressbar" aria-valuenow={Math.round(p)} aria-valuemin={0} aria-valuemax={100}>
      <div className={cn("h-full rounded-full", p >= 90 ? "bg-rose-500" : p >= 70 ? "bg-amber-500" : "bg-brand-500")} style={{ width: `${p}%` }} />
    </div>
  );
}
