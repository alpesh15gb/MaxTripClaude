import { cn, money } from "@/lib/format";

type Fmt = "money" | "count";
const fmt = (v: number, f: Fmt) => (f === "money" ? money(v) : v.toLocaleString("en-IN"));
const compact = (v: number) => {
  if (v >= 1e7) return `₹${(v / 1e7).toFixed(1).replace(/\.0$/, "")}Cr`;
  if (v >= 1e5) return `₹${(v / 1e5).toFixed(1).replace(/\.0$/, "")}L`;
  if (v >= 1e3) return `₹${(v / 1e3).toFixed(0)}k`;
  return `₹${Math.round(v)}`;
};

function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}

/**
 * Single-series column chart. Plot area is SVG (gridlines + bars with 4px rounded tops anchored to the baseline);
 * labels are HTML so they stay crisp at any width. Each column shows its exact value on hover/focus.
 */
export function ColumnChart({ data, format = "money", height = 180, highlightLast = true, label }: { data: { label: string; value: number; sub?: string }[]; format?: Fmt; height?: number; highlightLast?: boolean; label: string }) {
  const max = niceMax(Math.max(...data.map((d) => d.value), 0));
  const W = 100 * data.length;
  const H = 100;
  const bw = 46;
  const ticks = [0, 0.5, 1];
  return (
    <figure aria-label={label}>
      <div className="flex gap-3">
        <div className="relative w-10 shrink-0 text-right text-[11px] text-ink-400 tabular" style={{ height }} aria-hidden>
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 -translate-y-1/2" style={{ top: `${(1 - t) * 100}%` }}>
              {format === "money" ? compact(max * t) : Math.round(max * t)}
            </span>
          ))}
        </div>
        <div className="relative min-w-0 flex-1">
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="block w-full overflow-visible" style={{ height }} aria-hidden>
            {ticks.map((t) => (
              <line key={t} x1={0} x2={W} y1={H - t * H} y2={H - t * H} stroke="var(--color-ink-100)" strokeWidth={1} vectorEffect="non-scaling-stroke" strokeDasharray={t === 0 ? undefined : "3 4"} />
            ))}
          </svg>
          <div className="absolute inset-0 flex">
            {data.map((d, i) => {
              const h = (d.value / max) * 100;
              const last = highlightLast && i === data.length - 1;
              return (
                <div key={d.label + i} className="group relative flex flex-1 items-end justify-center" tabIndex={0} aria-label={`${d.label}: ${fmt(d.value, format)}`}>
                  <div
                    className={cn("w-[46%] max-w-10 rounded-t-[4px] transition-colors", last ? "bg-brand-600" : "bg-brand-300 group-hover:bg-brand-500 group-focus:bg-brand-500")}
                    style={{ height: `${Math.max(d.value > 0 ? 1.5 : 0, h)}%`, width: `${bw}%` }}
                  />
                  <div className="pointer-events-none absolute left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-lg bg-ink-900 px-2.5 py-1.5 text-xs text-white shadow-lift group-hover:block group-focus:block" style={{ bottom: `${h}%` }}>
                    <span className="font-bold tabular">{fmt(d.value, format)}</span>
                    <span className="ml-1.5 text-ink-300">{d.sub ?? d.label}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <div className="ml-[3.25rem] mt-2 flex text-[11px] font-medium text-ink-500">
        {data.map((d, i) => (
          <span key={d.label + i} className="flex-1 truncate text-center">
            {d.label}
          </span>
        ))}
      </div>
    </figure>
  );
}

/** Horizontal bars, each directly labelled with its value and share. */
export function BarList({ items, format = "money", empty = "Nothing to show for this period." }: { items: { label: string; value: number; sub?: string }[]; format?: Fmt; empty?: string }) {
  if (!items.length) return <p className="py-6 text-center text-sm text-ink-500">{empty}</p>;
  const max = Math.max(...items.map((i) => i.value), 1);
  const total = items.reduce((a, i) => a + i.value, 0) || 1;
  return (
    <ul className="space-y-3.5">
      {items.map((i) => (
        <li key={i.label}>
          <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate font-semibold text-ink-800">
              {i.label}
              {i.sub && <span className="ml-2 text-xs font-normal text-ink-500">{i.sub}</span>}
            </span>
            <span className="shrink-0 font-bold text-ink-900 tabular">
              {fmt(i.value, format)}
              <span className="ml-1.5 text-xs font-medium text-ink-400">{Math.round((i.value / total) * 100)}%</span>
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-ink-100">
            <div className="h-full rounded-full bg-brand-500" style={{ width: `${Math.max(1, (i.value / max) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Ring gauge for a single percentage (e.g. policy compliance). */
export function Ring({ pct, size = 112, label }: { pct: number | null; size?: number; label: string }) {
  const r = 42;
  const c = 2 * Math.PI * r;
  const v = pct ?? 0;
  const tone = pct == null ? "var(--color-ink-200)" : v >= 85 ? "#059669" : v >= 65 ? "#d97706" : "#e11d48";
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={`${label}: ${pct == null ? "no data" : pct + "%"}`}>
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
        <circle cx="50" cy="50" r={r} fill="none" stroke="var(--color-ink-100)" strokeWidth="9" />
        <circle cx="50" cy="50" r={r} fill="none" stroke={tone} strokeWidth="9" strokeLinecap="round" strokeDasharray={`${(v / 100) * c} ${c}`} />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <span className="text-2xl font-extrabold text-ink-900 tabular">{pct == null ? "—" : `${pct}%`}</span>
      </div>
    </div>
  );
}

/** Stacked share bar (e.g. spend split by product) with a labelled legend underneath. */
export function ShareBar({ items }: { items: { label: string; value: number; className: string }[] }) {
  const total = items.reduce((a, i) => a + i.value, 0);
  if (!total) return <div className="h-3 rounded-full bg-ink-100" />;
  const shown = items.filter((i) => i.value > 0);
  return (
    <div>
      <div className="flex h-3 gap-[2px] overflow-hidden rounded-full">
        {shown.map((i) => (
          <div key={i.label} className={cn("h-full first:rounded-l-full last:rounded-r-full", i.className)} style={{ width: `${(i.value / total) * 100}%` }} title={`${i.label}: ${money(i.value)}`} />
        ))}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-xs">
        {items.map((i) => (
          <li key={i.label} className="flex items-center gap-1.5 text-ink-600">
            <span className={cn("h-2.5 w-2.5 rounded-sm", i.className)} />
            {i.label}
            <span className="font-bold text-ink-900 tabular">{Math.round((i.value / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
