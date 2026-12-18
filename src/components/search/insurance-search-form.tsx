"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { CalendarDays, Globe, MapPin, Plus, Users, X } from "lucide-react";
import { CITIES } from "@/lib/providers/mock/data";
import type { InsuranceSearch } from "@/lib/providers/types";
import { insuranceSearchUrl } from "@/lib/search-params";
import { addDays, cn, fmtDate, nightsBetween, parseDay, toDay } from "@/lib/format";
import { CompactShell, DateTile, PopoverTile, SearchButton, Segmented, plural } from "./primitives";
import { TextSuggest, type Suggestion } from "./text-suggest";

const INTL = ["Dubai, UAE", "Singapore", "Thailand", "Bali, Indonesia", "Maldives", "Malaysia", "Sri Lanka", "Nepal", "Vietnam", "Hong Kong", "France", "Switzerland", "Italy", "Germany", "United Kingdom", "USA", "Canada", "Australia", "Japan"];
const DOMESTIC = CITIES.filter((c) => c.country === "India").map((c) => `${c.name}, ${c.state}`).concat(["Leh-Ladakh", "Andaman Islands", "Kashmir", "Sikkim", "Kerala", "All of India"]);

function suggest(list: string[], q: string, icon: React.ReactNode): Suggestion[] {
  const s = q.trim().toLowerCase();
  return list
    .filter((x) => !s || x.toLowerCase().includes(s))
    .slice(0, 8)
    .map((x) => ({ value: x, title: x, icon }));
}

export function InsuranceSearchForm({ initial, compact }: { initial?: Partial<InsuranceSearch>; compact?: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const today = toDay(new Date());
  const trip: InsuranceSearch["tripType"] = "INTERNATIONAL";
  const [dest, setDest] = useState(initial?.destination ?? "");
  const [start, setStart] = useState(initial?.startDate && initial.startDate >= today ? initial.startDate : toDay(addDays(new Date(), 7)));
  const [end, setEnd] = useState(initial?.endDate && initial.endDate >= start ? initial.endDate : toDay(addDays(parseDay(start), 6)));
  const [ages, setAges] = useState<(number | "")[]>(initial?.ages?.length ? initial.ages : [30]);
  const [error, setError] = useState<string | null>(null);

  const days = nightsBetween(start, end) + 1;
  const validAges = ages.filter((a): a is number => typeof a === "number" && a > 0 && a < 100);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dest.trim()) return setError("Tell us where you're travelling.");
    if (validAges.length !== ages.length) return setError("Enter an age between 1 and 99 for every traveller.");
    if (end < start) return setError("Trip end must be on or after the start date.");
    setError(null);
    const q: InsuranceSearch = { tripType: trip, destination: dest.trim(), startDate: start, endDate: end, travellers: validAges.length, ages: validAges };
    startTransition(() => router.push(insuranceSearchUrl(q)));
  };

  const tiles = (
    <div
      className={cn(
        "grid grid-cols-2 gap-2.5",
        compact
          ? "md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] md:gap-2"
          : "lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.1fr)]",
      )}
    >
      <TextSuggest
        label="Destination"
        icon={trip === "INTERNATIONAL" ? <Globe className="h-3.5 w-3.5" aria-hidden /> : <MapPin className="h-3.5 w-3.5" aria-hidden />}
        value={dest}
        onChange={(v) => {
          setDest(v);
          setError(null);
        }}
        placeholder={trip === "INTERNATIONAL" ? "Countries, e.g. France, Italy" : "City or state"}
        suggest={(q) => suggest(trip === "INTERNATIONAL" ? INTL : DOMESTIC, q, trip === "INTERNATIONAL" ? <Globe className="h-4 w-4" /> : <MapPin className="h-4 w-4" />)}
        compact={compact}
        className={cn("col-span-2", compact ? "md:col-span-1" : "lg:col-span-1")}
      />
      <DateTile
        label="Trip starts"
        icon={<CalendarDays className="h-3.5 w-3.5" aria-hidden />}
        value={start}
        min={today}
        onChange={(d) => {
          setStart(d);
          if (end < d) setEnd(toDay(addDays(parseDay(d), 6)));
        }}
        compact={compact}
      />
      <DateTile label={compact ? "Trip ends" : `Trip ends · ${plural(days, "day")}`} icon={<CalendarDays className="h-3.5 w-3.5" aria-hidden />} value={end} min={start} onChange={setEnd} compact={compact} />
      <PopoverTile
        label="Travellers"
        icon={<Users className="h-3.5 w-3.5" aria-hidden />}
        value={plural(ages.length, "traveller")}
        sub={validAges.length ? `Ages ${validAges.join(", ")}` : "Add ages"}
        compact={compact}
        title="Traveller ages"
        className={cn("col-span-2", compact ? "md:col-span-1" : "lg:col-span-1")}
      >
        <div className="px-4 py-3">
          <p className="text-xs text-ink-500">Premiums depend on age. Enter each traveller&apos;s age on the trip start date. You&apos;ll add passport details at checkout.</p>
          <ul className="mt-3 space-y-2">
            {ages.map((a, i) => (
              <li key={i} className="flex items-center gap-3">
                <label htmlFor={`age-${i}`} className="w-24 text-sm font-semibold text-ink-700">
                  Traveller {i + 1}
                </label>
                <div className="relative flex-1">
                  <input
                    id={`age-${i}`}
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={99}
                    value={a}
                    onChange={(e) => {
                      const v = e.target.value === "" ? "" : Math.max(0, Math.min(99, Math.floor(Number(e.target.value))));
                      setAges((xs) => xs.map((x, j) => (j === i ? v : x)));
                    }}
                    className="h-11 w-full rounded-xl border border-ink-200 px-3 pr-14 text-sm font-semibold focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/15"
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-ink-400">years</span>
                </div>
                <button
                  type="button"
                  onClick={() => setAges((xs) => xs.filter((_, j) => j !== i))}
                  disabled={ages.length === 1}
                  aria-label={`Remove traveller ${i + 1}`}
                  className="grid h-10 w-10 place-items-center rounded-full text-ink-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"
                >
                  <X className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
          {ages.length < 9 && (
            <button
              type="button"
              onClick={() => setAges((xs) => [...xs, 30])}
              className="mt-3 inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-brand-300 text-sm font-bold text-brand-700 hover:bg-brand-50"
            >
              <Plus className="h-4 w-4" /> Add traveller
            </button>
          )}
        </div>
      </PopoverTile>
      {compact && <SearchButton pending={pending} compact className="col-span-2 md:col-span-1">Update</SearchButton>}
    </div>
  );

  // TripSafe covers international trips only, so there is no domestic option.
  const tripControl = (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1.5 text-xs font-bold text-brand-700">
      <Globe className="h-3.5 w-3.5" aria-hidden /> International travel insurance by TripSafe
    </span>
  );

  if (compact) {
    return (
      <CompactShell
        summary={
          <>
            <span className="block truncate text-sm font-extrabold text-ink-900">{dest || "Travel insurance"}</span>
            <span className="block truncate text-xs text-ink-500">
              {fmtDate(start, { day: "numeric", month: "short" })} – {fmtDate(end, { day: "numeric", month: "short" })} · {plural(ages.length, "traveller")}
            </span>
          </>
        }
      >
        <form onSubmit={submit} className="rounded-2xl border border-ink-100 bg-white p-2 shadow-soft">
          <div className="mb-2 px-1 pt-1">{tripControl}</div>
          {tiles}
          {error && <p role="alert" className="px-2 pt-2 text-sm font-medium text-rose-600">{error}</p>}
        </form>
      </CompactShell>
    );
  }

  return (
    <form onSubmit={submit}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        {tripControl}
        <p className="text-xs font-medium text-ink-500">Medical cover, trip delays, lost baggage and 24/7 assistance abroad</p>
      </div>
      {tiles}
      {error && <p role="alert" className="mt-3 text-sm font-medium text-rose-600">{error}</p>}
      <div className="mt-4 flex justify-end">
        <SearchButton pending={pending} className="w-full sm:w-auto sm:min-w-48">
          Get quotes
        </SearchButton>
      </div>
    </form>
  );
}
