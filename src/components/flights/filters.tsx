"use client";
import { Moon, Sun, Sunrise, Sunset } from "lucide-react";
import { AirlineLogo } from "@/components/ui";
import { cn, money } from "@/lib/format";
import { bucketOf, mostStops, TIME_BUCKETS, type TimeBucket, type VFlight, type VLeg } from "./model";

export interface FlightFilters {
  stops: number[]; // 0, 1, 2 (= 2+)
  onwardTimes: TimeBucket[];
  returnTimes: TimeBucket[];
  airlines: string[];
  refundable: boolean;
  maxPrice: number | null;
}
export const EMPTY_FILTERS: FlightFilters = { stops: [], onwardTimes: [], returnTimes: [], airlines: [], refundable: false, maxPrice: null };

export const activeCount = (f: FlightFilters) =>
  f.stops.length + f.onwardTimes.length + f.returnTimes.length + f.airlines.length + (f.refundable ? 1 : 0) + (f.maxPrice != null ? 1 : 0);

export function applyFilters(list: VFlight[], f: FlightFilters, leg: "onward" | "return") {
  const times = leg === "onward" ? f.onwardTimes : f.returnTimes;
  return list.filter(
    (x) =>
      (!f.stops.length || f.stops.includes(Math.min(2, mostStops(x)))) &&
      (!times.length || times.includes(bucketOf(x.depart))) &&
      (!x.back || !f.returnTimes.length || f.returnTimes.includes(bucketOf(x.back.depart))) &&
      (!f.airlines.length || f.airlines.includes(x.airline)) &&
      (!f.refundable || x.fares.some((fa) => fa.refundable)) &&
      (f.maxPrice == null || x.price <= f.maxPrice),
  );
}

const TIME_ICON: Record<TimeBucket, React.ReactNode> = {
  night: <Moon className="h-4 w-4" aria-hidden />,
  morning: <Sunrise className="h-4 w-4" aria-hidden />,
  afternoon: <Sun className="h-4 w-4" aria-hidden />,
  evening: <Sunset className="h-4 w-4" aria-hidden />,
};

const toggle = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
const minOf = (xs: VFlight[]) => (xs.length ? Math.min(...xs.map((x) => x.price)) : null);

export function FilterPanel({
  all,
  onward,
  ret,
  value,
  onChange,
  roundTrip,
  fromCode,
  toCode,
}: {
  all: VFlight[];
  onward: VFlight[];
  ret: VLeg[];
  value: FlightFilters;
  onChange: (f: FlightFilters) => void;
  roundTrip: boolean;
  fromCode: string;
  toCode: string;
}) {
  const set = (patch: Partial<FlightFilters>) => onChange({ ...value, ...patch });
  const stopsOpts = [0, 1, 2]
    .map((n) => ({ n, list: all.filter((x) => Math.min(2, mostStops(x)) === n) }))
    // Non-stop always shows, so shoppers can see when a route has none.
    .filter((o) => o.n === 0 || o.list.length || value.stops.includes(o.n));
  const airlines = Object.values(
    all.reduce<Record<string, { code: string; name: string; min: number; count: number }>>((acc, x) => {
      const a = (acc[x.airline] ??= { code: x.airline, name: x.airlineName, min: x.price, count: 0 });
      a.min = Math.min(a.min, x.price);
      a.count++;
      return acc;
    }, {}),
  ).sort((a, b) => a.min - b.min);
  const lo = minOf(all) ?? 0;
  const hi = all.length ? Math.max(...all.map((x) => x.price)) : 0;
  const step = Math.max(50, Math.round((hi - lo) / 40 / 50) * 50);

  return (
    <div className="space-y-6">
      <Group title="Stops">
        <div className="grid grid-cols-[repeat(auto-fit,minmax(6rem,1fr))] gap-2">
          {stopsOpts.map(({ n, list }) => (
            <Chip key={n} active={value.stops.includes(n)} disabled={!list.length && !value.stops.includes(n)} onClick={() => set({ stops: toggle(value.stops, n) })}>
              <span className="block text-sm font-bold">{n === 0 ? "Non-stop" : n === 1 ? "1 stop" : "2+ stops"}</span>
              <span className="block text-[11px] font-semibold text-ink-500 tabular">{list.length ? money(minOf(list)!) : "None"}</span>
            </Chip>
          ))}
        </div>
      </Group>

      <TimeGroup title={roundTrip ? `Departure from ${fromCode}` : "Departure time"} list={onward} value={value.onwardTimes} onChange={(v) => set({ onwardTimes: v })} />
      {roundTrip && <TimeGroup title={`Departure from ${toCode}`} list={ret} value={value.returnTimes} onChange={(v) => set({ returnTimes: v })} />}

      <Group title="Fare type">
        <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl border border-ink-200 px-3 text-sm font-semibold text-ink-800 hover:border-ink-300">
          Refundable fares only
          <input type="checkbox" checked={value.refundable} onChange={(e) => set({ refundable: e.target.checked })} className="h-4.5 w-4.5 accent-brand-600" />
        </label>
      </Group>

      {hi > lo && (
        <Group title="Price">
          <div className="flex items-center justify-between text-xs font-semibold text-ink-500">
            <span className="tabular">{money(lo)}</span>
            <span className="rounded-lg bg-brand-50 px-2 py-1 font-bold text-brand-700 tabular">Up to {money(value.maxPrice ?? hi)}</span>
          </div>
          <input
            type="range"
            min={lo}
            max={hi}
            step={step}
            value={value.maxPrice ?? hi}
            aria-label="Maximum price"
            onChange={(e) => {
              const v = Number(e.target.value);
              set({ maxPrice: v >= hi ? null : v });
            }}
            className="mt-3 w-full accent-brand-600"
          />
        </Group>
      )}

      <Group title="Airlines">
        <ul className="space-y-1">
          {airlines.map((a) => (
            <li key={a.code}>
              <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-2 hover:bg-ink-50">
                <input type="checkbox" checked={value.airlines.includes(a.code)} onChange={() => set({ airlines: toggle(value.airlines, a.code) })} className="h-4.5 w-4.5 accent-brand-600" />
                <AirlineLogo code={a.code} size={26} className="rounded-lg" />
                <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink-800">
                  {a.name} <span className="font-normal text-ink-400">({a.count})</span>
                </span>
                <span className="text-xs font-bold text-ink-600 tabular">{money(a.min)}</span>
              </label>
            </li>
          ))}
        </ul>
      </Group>
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset>
      <legend className="mb-2.5 text-xs font-bold uppercase tracking-wider text-ink-500">{title}</legend>
      {children}
    </fieldset>
  );
}

function Chip({ active, disabled, onClick, children }: { active: boolean; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "min-h-14 rounded-xl border px-2 py-2 text-center text-ink-800 transition",
        active ? "border-brand-500 bg-brand-50 text-brand-800 ring-1 ring-brand-500" : "border-ink-200 bg-white hover:border-ink-300",
        disabled && "cursor-not-allowed opacity-50 hover:border-ink-200",
      )}
    >
      {children}
    </button>
  );
}

function TimeGroup({ title, list, value, onChange }: { title: string; list: VLeg[]; value: TimeBucket[]; onChange: (v: TimeBucket[]) => void }) {
  return (
    <Group title={title}>
      <div className="grid grid-cols-2 gap-2">
        {TIME_BUCKETS.map((b) => {
          const n = list.filter((x) => bucketOf(x.depart) === b.key).length;
          return (
            <Chip key={b.key} active={value.includes(b.key)} onClick={() => onChange(toggle(value, b.key))}>
              <span className={cn("mx-auto mb-0.5 flex w-fit", n ? "text-accent-500" : "text-ink-300")}>{TIME_ICON[b.key]}</span>
              <span className="block text-[11px] font-bold">{b.label}</span>
              <span className="block text-[10px] font-semibold text-ink-400">{n} flight{n === 1 ? "" : "s"}</span>
            </Chip>
          );
        })}
      </div>
    </Group>
  );
}
