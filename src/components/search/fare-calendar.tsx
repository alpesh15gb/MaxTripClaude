"use client";
// Month calendar with the lowest fare under each day, the way MakeMyTrip, ixigo and Cleartrip show it:
// cheapest days in green, blank days when nobody has searched them lately, prices for one adult.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { addDays, cn, fmtDate, parseDay, toDay } from "@/lib/format";
import { FloatingPanel, TileBody, tileClass } from "./primitives";

export interface FareRoute {
  from: string;
  to: string;
  cabin: string;
}
type Prices = Record<string, number | null>;

const monthStart = (d: string) => `${d.slice(0, 7)}-01`;
const addMonths = (m: string, n: number) => {
  const d = parseDay(m);
  return toDay(new Date(d.getFullYear(), d.getMonth() + n, 1));
};
const compact = (n: number) => (n >= 100000 ? `₹${(n / 100000).toFixed(1)}L` : `₹${n.toLocaleString("en-IN")}`);

/** Loads calendar fares for a route; asks once more a little later if some days were still blank. */
export function useFares(route: FareRoute | null, start: string, days = 62) {
  const [prices, setPrices] = useState<Prices>({});
  const [loading, setLoading] = useState(false);
  const key = route ? `${route.from}-${route.to}-${route.cabin}-${start}-${days}` : "";
  useEffect(() => {
    if (!route) return;
    let off = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = (again: boolean) => {
      setLoading(true);
      fetch(`/api/fares/calendar?${new URLSearchParams({ from: route.from, to: route.to, cabin: route.cabin, start, days: String(days) })}`)
        .then((r) => (r.ok ? r.json() : { days: [] }))
        .then((d: { days: { date: string; price: number | null }[] }) => {
          if (off) return;
          setPrices((p) => {
            const next = { ...p };
            for (const x of d.days) next[x.date] = x.price;
            return next;
          });
          // Live mode fills blank days in the background: look once more after a while.
          if (again && d.days.some((x) => x.price == null)) timer = setTimeout(() => load(false), 20_000);
        })
        .catch(() => {})
        .finally(() => !off && setLoading(false));
    };
    load(true);
    return () => {
      off = true;
      if (timer) clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return { prices, loading };
}

export function FareCalendar({
  route,
  value,
  min,
  onPick,
  rangeStart,
  months = 2,
}: {
  route: FareRoute | null;
  value?: string;
  min: string;
  onPick: (d: string) => void;
  /** For a return date: the departure, so the trip shows as a range. */
  rangeStart?: string;
  months?: number;
}) {
  const [first, setFirst] = useState(() => monthStart(value && value >= min ? value : min));
  const { prices, loading } = useFares(route, first < monthStart(min) ? min : first, 31 * months + 1);
  const firstAllowed = monthStart(min);

  // Cheap days: the lowest fifth of the known prices in view are shown in green.
  const cheap = useMemo(() => {
    const list = Object.values(prices).filter((p): p is number => p != null).sort((a, b) => a - b);
    return list.length >= 3 ? list[Math.max(0, Math.floor(list.length * 0.2) - 1)] : list[0] ?? null;
  }, [prices]);

  return (
    <div className="p-3 sm:p-4">
      <div className="mb-2 flex items-center justify-between">
        <button
          type="button"
          onClick={() => setFirst((f) => addMonths(f, -1))}
          disabled={first <= firstAllowed}
          aria-label="Previous month"
          className="grid h-9 w-9 place-items-center rounded-full text-ink-600 transition hover:bg-ink-100 disabled:opacity-30"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <p className="text-xs text-ink-500">{route ? (loading ? "Checking fares…" : "Lowest fare for 1 adult") : "Pick both cities to see fares"}</p>
        <button type="button" onClick={() => setFirst((f) => addMonths(f, 1))} aria-label="Next month" className="grid h-9 w-9 place-items-center rounded-full text-ink-600 transition hover:bg-ink-100">
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>
      <div className={cn("grid gap-6", months > 1 && "sm:grid-cols-2")}>
        {Array.from({ length: months }, (_, i) => (
          <Month key={i} month={addMonths(first, i)} value={value} min={min} prices={prices} cheap={cheap} onPick={onPick} rangeStart={rangeStart} />
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-ink-100 pt-3 text-[11px] text-ink-500">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-emerald-500" /> Cheapest days
        </span>
        <span>From recent searches. The live price shows when you search.</span>
      </div>
    </div>
  );
}

function Month({
  month,
  value,
  min,
  prices,
  cheap,
  onPick,
  rangeStart,
  className,
}: {
  month: string;
  value?: string;
  min: string;
  prices: Prices;
  cheap: number | null;
  onPick: (d: string) => void;
  rangeStart?: string;
  className?: string;
}) {
  const d0 = parseDay(month);
  const lead = (d0.getDay() + 6) % 7; // weeks start on Monday
  const len = new Date(d0.getFullYear(), d0.getMonth() + 1, 0).getDate();
  const today = toDay(new Date());
  return (
    <div className={className}>
      <p className="mb-2 text-center text-sm font-bold text-ink-900">{fmtDate(month, { month: "long", year: "numeric" })}</p>
      <div className="grid grid-cols-7 text-center text-[10px] font-bold uppercase tracking-wider text-ink-400">
        {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((w) => (
          <span key={w} className="pb-1">
            {w}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-y-1">
        {Array.from({ length: lead }, (_, i) => (
          <span key={`b${i}`} />
        ))}
        {Array.from({ length: len }, (_, i) => {
          const d = toDay(addDays(d0, i));
          const off = d < min;
          const p = prices[d];
          const picked = d === value;
          const inRange = !!rangeStart && !!value && d > rangeStart && d < value;
          const isStart = !!rangeStart && d === rangeStart;
          const low = p != null && cheap != null && p <= cheap;
          return (
            <button
              key={d}
              type="button"
              disabled={off}
              onClick={() => onPick(d)}
              aria-pressed={picked}
              aria-label={`${fmtDate(d, { weekday: "long", day: "numeric", month: "long" })}${p != null ? `, from ${compact(p)}` : ""}`}
              className={cn(
                "mx-auto flex h-12 w-full max-w-[3.25rem] flex-col items-center justify-center rounded-xl text-sm transition",
                off ? "cursor-not-allowed text-ink-300" : "hover:bg-brand-50",
                inRange && "rounded-none bg-brand-50",
                isStart && "bg-brand-100 font-bold text-brand-800",
                picked && "bg-brand-600 text-white shadow-soft hover:bg-brand-600",
              )}
            >
              <span className={cn("font-semibold tabular", d === today && !picked && "text-brand-600 underline decoration-2 underline-offset-2")}>{i + 1}</span>
              <span className={cn("h-3 text-[10px] font-semibold leading-3 tabular", picked ? "text-white/90" : low ? "text-emerald-600" : "text-ink-500")}>{!off && p != null ? compact(p) : ""}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** A date tile that opens the fare calendar (in place of the browser's plain date picker). */
export function FareDateTile({
  label,
  icon,
  value,
  min,
  route,
  onChange,
  placeholder = "Add date",
  compact: small,
  onClear,
  onActivate,
  rangeStart,
  extra,
  align = "left",
}: {
  align?: "left" | "right";
  label: string;
  icon?: ReactNode;
  value?: string;
  min: string;
  route: FareRoute | null;
  onChange: (d: string) => void;
  placeholder?: string;
  compact?: boolean;
  onClear?: () => void;
  onActivate?: () => void;
  rangeStart?: string;
  extra?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const shown = value ? fmtDate(value, { day: "numeric", month: "short" }) + "’" + value.slice(2, 4) : undefined;
  const sub = value ? fmtDate(value, { weekday: "long" }) : undefined;
  return (
    <div ref={ref} className="relative min-w-0">
      <button
        type="button"
        onClick={() => (onActivate?.(), setOpen((o) => !o))}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${label}${value ? `, ${fmtDate(value)}` : ""}`}
        className={tileClass(small, "cursor-pointer")}
      >
        <TileBody label={label} icon={icon} value={shown} sub={sub} placeholder={placeholder} compact={small} />
      </button>
      {onClear && value && (
        <span
          role="button"
          tabIndex={0}
          onClick={onClear}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onClear()}
          aria-label={`Remove ${label.toLowerCase()}`}
          className="absolute right-1.5 top-1.5 z-10 grid h-8 w-8 cursor-pointer place-items-center rounded-full text-ink-400 hover:bg-ink-100 hover:text-ink-700"
        >
          <X className="h-4 w-4" />
        </span>
      )}
      <FloatingPanel open={open} onClose={() => setOpen(false)} anchorRef={ref} title={label} width={640} align={align}>
        {extra}
        <FareCalendar
          route={route}
          value={value}
          min={min}
          rangeStart={rangeStart}
          onPick={(d) => {
            onChange(d);
            setOpen(false);
          }}
        />
      </FloatingPanel>
    </div>
  );
}
