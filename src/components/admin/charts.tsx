// Hand-rolled, dependency-free charts (server components; CSS-only hover tooltips).
import { cn, fmtDate, money } from "@/lib/format";
import { compactInr, pct, PRODUCT_COLOR, PRODUCT_LABEL, STAGE_LABEL } from "@/lib/admin/constants";

function niceMax(v: number) {
  if (v <= 0) return 1000;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return step * p;
}

/** Daily GBV as bars with the margin drawn as an area line on top. */
export function RevenueChart({ data }: { data: { day: string; gbv: number; margin: number; count: number }[] }) {
  const max = niceMax(Math.max(...data.map((d) => d.gbv), 1));
  const mMax = niceMax(Math.max(...data.map((d) => d.margin), 1));
  const H = 220;
  const n = data.length;
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const pts = data.map((d, i) => [((i + 0.5) / n) * 100, 100 - (d.margin / mMax) * 100] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(2)},${y.toFixed(2)}`).join(" ");
  const area = `${line} L${pts.at(-1)?.[0].toFixed(2)},100 L${pts[0]?.[0].toFixed(2)},100 Z`;
  const labelEvery = n <= 7 ? 1 : n <= 31 ? 5 : 15;
  const empty = data.every((d) => d.gbv === 0);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-ink-500">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-brand-500" /> Gross booking value
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 rounded bg-accent-500" /> Net margin (right axis)
        </span>
      </div>
      <div className="relative flex gap-2">
        {/* Left axis */}
        <div className="relative w-11 shrink-0 text-right text-[10px] text-ink-400 tabular" style={{ height: H }}>
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 -translate-y-1/2" style={{ top: `${(1 - t) * 100}%` }}>
              {compactInr(max * t)}
            </span>
          ))}
        </div>
        <div className="relative min-w-0 flex-1" style={{ height: H }}>
          {ticks.map((t) => (
            <div key={t} className={cn("absolute inset-x-0 border-t", t === 0 ? "border-ink-200" : "border-dashed border-ink-100")} style={{ top: `${(1 - t) * 100}%` }} />
          ))}
          {/* Bars */}
          <div className="absolute inset-0 flex items-end">
            {data.map((d) => (
              <div key={d.day} className="group relative flex h-full min-w-0 flex-1 items-end justify-center">
                <div className="w-[62%] max-w-7 rounded-t-[4px] bg-brand-500/85 transition-colors group-hover:bg-brand-600" style={{ height: `${(d.gbv / max) * 100}%`, minHeight: d.gbv ? 2 : 0 }} />
                <div className="absolute inset-y-0 left-1/2 -z-0 w-px -translate-x-1/2 bg-ink-300/0 group-hover:bg-ink-300/60" />
                <div className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-1 hidden w-44 -translate-x-1/2 rounded-xl bg-ink-900 px-3 py-2 text-xs text-white shadow-lift group-hover:block">
                  <p className="font-semibold">{fmtDate(d.day, { weekday: "short", day: "numeric", month: "short" })}</p>
                  <p className="mt-1 flex justify-between gap-2 tabular">
                    <span className="text-ink-300">GBV</span> {money(d.gbv)}
                  </p>
                  <p className="flex justify-between gap-2 tabular">
                    <span className="text-ink-300">Margin</span> {money(d.margin)}
                  </p>
                  <p className="flex justify-between gap-2 tabular">
                    <span className="text-ink-300">Bookings</span> {d.count}
                  </p>
                </div>
              </div>
            ))}
          </div>
          {/* Margin line */}
          {!empty && (
            <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
              <defs>
                <linearGradient id="mg" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#ff5b1b" stopOpacity="0.22" />
                  <stop offset="1" stopColor="#ff5b1b" stopOpacity="0" />
                </linearGradient>
              </defs>
              <path d={area} fill="url(#mg)" />
              <path d={line} fill="none" stroke="#ff5b1b" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
            </svg>
          )}
          {empty && <p className="absolute inset-0 grid place-items-center text-sm text-ink-400">No confirmed bookings in this period yet.</p>}
        </div>
        {/* Right axis */}
        <div className="relative hidden w-10 shrink-0 text-[10px] text-accent-600 tabular sm:block" style={{ height: H }}>
          {ticks.map((t) => (
            <span key={t} className="absolute left-0 -translate-y-1/2" style={{ top: `${(1 - t) * 100}%` }}>
              {compactInr(mMax * t)}
            </span>
          ))}
        </div>
      </div>
      <div className="mt-2 flex gap-2">
        <div className="w-11 shrink-0" />
        <div className="flex min-w-0 flex-1">
          {data.map((d, i) => (
            <div key={d.day} className="relative h-4 min-w-0 flex-1 text-[10px] text-ink-400"><span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap">
              {i % labelEvery === 0 ? fmtDate(d.day, { day: "numeric", month: "short" }) : ""}</span>
            </div>
          ))}
        </div>
        <div className="hidden w-10 shrink-0 sm:block" />
      </div>
    </div>
  );
}

/** Donut of product mix by GBV. */
export function Donut({ data }: { data: { product: string; value: number; count: number }[] }) {
  const total = data.reduce((a, d) => a + d.value, 0);
  const R = 42;
  const C = 2 * Math.PI * R;
  let acc = 0;
  return (
    <div className="flex items-center gap-5">
      <div className="relative h-36 w-36 shrink-0">
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-label="Product mix">
          <circle cx="50" cy="50" r={R} fill="none" stroke="#eceef6" strokeWidth="12" />
          {total > 0 &&
            data.map((d) => {
              const len = (d.value / total) * C;
              const el = (
                <circle key={d.product} cx="50" cy="50" r={R} fill="none" stroke={PRODUCT_COLOR[d.product]} strokeWidth="12" strokeDasharray={`${Math.max(0, len - 1.2)} ${C}`} strokeDashoffset={-acc}>
                  <title>{`${PRODUCT_LABEL[d.product]}: ${money(d.value)}`}</title>
                </circle>
              );
              acc += len;
              return el;
            })}
        </svg>
        <div className="absolute inset-0 grid place-items-center text-center">
          <div>
            <p className="text-[11px] font-medium text-ink-500">Total GBV</p>
            <p className="text-base font-extrabold text-ink-900 tabular">{compactInr(total)}</p>
          </div>
        </div>
      </div>
      <ul className="w-full space-y-2.5">
        {data.map((d) => (
          <li key={d.product} className="flex items-center gap-2.5 text-sm">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: PRODUCT_COLOR[d.product] }} />
            <span className="min-w-0 flex-1 truncate font-medium text-ink-700">{PRODUCT_LABEL[d.product]}</span>
            <span className="text-right font-semibold text-ink-900 tabular">{total ? pct((d.value / total) * 100) : "0%"}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Horizontal funnel: each stage as a bar relative to the first, with drop-off between steps. */
export function FunnelChart({ data, compact }: { data: { stage: string; count: number }[]; compact?: boolean }) {
  const top = Math.max(data[0]?.count ?? 0, 1);
  return (
    <ol className={cn("space-y-1", compact && "space-y-0.5")}>
      {data.map((d, i) => {
        const prev = i ? data[i - 1].count : null;
        const drop = prev ? ((prev - d.count) / prev) * 100 : null;
        const w = (d.count / top) * 100;
        const last = i === data.length - 1;
        return (
          <li key={d.stage}>
            {drop != null && drop > 0 && (
              <p className={cn("flex items-center gap-1.5 pl-1 text-[11px] text-ink-400", compact ? "py-0.5" : "py-1")}>
                <span className="text-rose-500">↓ {pct(drop)}</span> dropped off
              </p>
            )}
            <div className="flex items-center gap-3">
              <div className="w-32 shrink-0 text-xs font-medium text-ink-600 sm:w-40">{STAGE_LABEL[d.stage]}</div>
              <div className="relative h-8 flex-1 overflow-hidden rounded-lg bg-ink-50">
                <div
                  className={cn("h-full rounded-lg", last ? "bg-gradient-to-r from-emerald-500 to-emerald-400" : "bg-gradient-to-r from-brand-600 to-brand-400")}
                  style={{ width: `${Math.max(w, d.count ? 2 : 0)}%`, opacity: last ? 1 : 1 - i * 0.1 }}
                />
                <span className={cn("absolute inset-y-0 flex items-center text-xs font-bold tabular", w > 22 ? "left-3 text-white" : "text-ink-700")} style={w > 22 ? undefined : { left: `calc(${w}% + 8px)` }}>
                  {d.count.toLocaleString("en-IN")}
                </span>
              </div>
              <div className="w-11 shrink-0 text-right text-xs font-semibold text-ink-500 tabular">{pct(w)}</div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** Tiny horizontal bar list for "top routes / cities". */
export function BarList({ items, empty = "No data yet" }: { items: { label: string; count: number; value: number }[]; empty?: string }) {
  const max = Math.max(...items.map((i) => i.value), 1);
  if (!items.length) return <p className="py-6 text-center text-sm text-ink-400">{empty}</p>;
  return (
    <ul className="space-y-2">
      {items.map((i) => (
        <li key={i.label} className="relative overflow-hidden rounded-lg">
          <div className="absolute inset-y-0 left-0 rounded-lg bg-brand-50" style={{ width: `${(i.value / max) * 100}%` }} />
          <div className="relative flex items-center gap-3 px-3 py-2 text-sm">
            <span className="flex-1 truncate font-medium text-ink-800">{i.label}</span>
            <span className="text-xs text-ink-500 tabular">{i.count} bkg</span>
            <span className="w-20 text-right font-semibold text-ink-900 tabular">{money(i.value)}</span>
          </div>
        </li>
      ))}
    </ul>
  );
}
