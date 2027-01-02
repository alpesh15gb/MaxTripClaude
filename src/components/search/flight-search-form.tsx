"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { ArrowLeftRight, CalendarDays, History, PlaneLanding, PlaneTakeoff, Plus, Users, X } from "lucide-react";
import { sellsRoute, type Airport } from "@/lib/providers/mock/data";
import { CABIN_LABEL, MAX_FLIGHT_LEGS, tripRoute, type Cabin, type FlightLegQuery, type FlightSearch } from "@/lib/providers/types";
import { flightSearchUrl } from "@/lib/search-params";
import { prefetchSearch } from "@/lib/prefetch-client";
import { addDays, cn, fmtDate, parseDay, toDay } from "@/lib/format";
import { FareDateTile } from "./fare-calendar";
import { useAirports } from "./use-airports";
import { CompactShell, Counter, PlacePicker, PopoverTile, SearchButton, Segmented, plural, type PlaceItem } from "./primitives";

const RECENT_KEY = "mt:recent-flights";
const CABINS: Cabin[] = ["ECONOMY", "PREMIUM_ECONOMY", "BUSINESS", "FIRST"];

const airportItem = (a: Airport): PlaceItem => ({ key: a.code, title: `${a.city}, ${a.country}`, subtitle: a.name, badge: a.code });

function readRecent(): FlightSearch[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => x && sellsRoute(x.from, x.to) && (!x.legs || x.legs.every((l: FlightLegQuery) => sellsRoute(l.from, l.to)))).slice(0, 5) : [];
  } catch {
    return [];
  }
}
function saveRecent(q: FlightSearch) {
  try {
    const key = (s: FlightSearch) => `${s.from}-${s.to}-${s.date}-${s.returnDate ?? ""}-${s.directOnly ? 1 : 0}-${s.legs ? JSON.stringify(s.legs) : ""}`;
    const list = [q, ...readRecent().filter((s) => key(s) !== key(q))].slice(0, 5);
    localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch {
    /* storage may be unavailable (private mode) */
  }
}

/** Shorter text on phones (where the tile shows a second line), fuller text in the one-line desktop bar. */
function Resp({ short, long }: { short: string; long: string }) {
  return (
    <>
      <span className="md:hidden">{short}</span>
      <span className="hidden md:inline">{long}</span>
    </>
  );
}

export function flightSummary(q: Pick<FlightSearch, "from" | "to" | "date" | "returnDate" | "pax" | "cabin" | "legs">) {
  const pax = q.pax.adults + q.pax.children + q.pax.infants;
  const last = q.returnDate ?? q.legs?.at(-1)?.date;
  return {
    route: q.legs ? tripRoute(q.legs) : `${q.from} ${q.returnDate ? "⇄" : "→"} ${q.to}`,
    dates: last ? `${fmtDate(q.date, { day: "numeric", month: "short" })} – ${fmtDate(last, { day: "numeric", month: "short" })}` : fmtDate(q.date),
    pax: `${plural(pax, "traveller")} · ${CABIN_LABEL[q.cabin]}`,
  };
}

/** places: the airports in `initial`, from the server, so their names show at once. */
export function FlightSearchForm({ initial, places, compact }: { initial?: Partial<FlightSearch>; places?: Airport[]; compact?: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const today = toDay(new Date());
  const [round, setRound] = useState(!!initial?.returnDate);
  const [from, setFrom] = useState(initial?.from ?? "DEL");
  const [to, setTo] = useState(initial?.to ?? "BOM");
  const [date, setDate] = useState(initial?.date && initial.date >= today ? initial.date : toDay(addDays(new Date(), 7)));
  const [ret, setRet] = useState<string | undefined>(initial?.returnDate);
  const [pax, setPax] = useState(initial?.pax ?? { adults: 1, children: 0, infants: 0 });
  const [cabin, setCabin] = useState<Cabin>(initial?.cabin ?? "ECONOMY");
  const [direct, setDirect] = useState(!!initial?.directOnly);
  const [error, setError] = useState<string | null>(null);
  const [spin, setSpin] = useState(false);
  const [recent, setRecent] = useState<FlightSearch[]>([]);
  /** Multi-city: the flights of the trip. Null for one way and round trip. */
  const [legs, setLegs] = useState<FlightLegQuery[] | null>(initial?.legs ?? null);

  useEffect(() => {
    if (!compact) setRecent(readRecent());
  }, [compact]);

  // Start the supplier search while the shopper is still deciding: once they have changed something
  // and the form has been still for a moment, or the moment they reach for the Search button. The
  // results page then joins that call (or finds it cached) instead of starting from zero.
  const touched = useRef(false);
  const legReady = (l: FlightLegQuery) => !!l.from && !!l.to && l.from !== l.to;
  const multiQuery = (list: FlightLegQuery[]): FlightSearch => ({ from: list[0].from, to: list[0].to, date: list[0].date, legs: list, pax, cabin, directOnly: direct || undefined });
  const current = (): FlightSearch | null => {
    if (legs) return legs.every(legReady) ? multiQuery(legs) : null;
    return from && to && from !== to && (!round || ret) ? { from, to, date, returnDate: round && ret ? (ret < date ? date : ret) : undefined, pax, cabin, directOnly: direct || undefined } : null;
  };
  const prefetch = (q: FlightSearch | null = current()) => {
    if (q) prefetchSearch("flight", flightSearchUrl(q).split("?")[1]);
  };
  useEffect(() => {
    if (!touched.current) {
      touched.current = true; // first run is the initial render, not the shopper
      return;
    }
    const t = setTimeout(() => prefetch(), 1200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from, to, date, ret, round, legs, pax, cabin, direct]);

  const airports = useAirports([from, to, ...(legs?.flatMap((l) => [l.from, l.to]) ?? [])].filter(Boolean), places);
  const A = airports.find(from);
  const B = airports.find(to);
  const airportItems = (q: string) => airports.search(q, 10).map(airportItem);
  const airportHint = airports.ready ? undefined : airports.failed ? "Couldn't load every airport. Check your connection and open this again." : "Looking through every airport…";
  const totalPax = pax.adults + pax.children + pax.infants;

  const setCount = (k: keyof typeof pax, n: number) => {
    setPax((p) => {
      const next = { ...p, [k]: n };
      if (next.infants > next.adults) next.infants = next.adults;
      return next;
    });
  };

  const swap = () => {
    setFrom(to);
    setTo(from);
    setSpin((s) => !s);
  };

  const go = (q: FlightSearch) => {
    saveRecent(q);
    startTransition(() => router.push(flightSearchUrl(q)));
  };

  /** Keeps the dates in order, and starts the next flight where this one now ends. */
  const setLeg = (i: number, patch: Partial<FlightLegQuery>) => {
    setLegs((list) => {
      if (!list) return list;
      const next = list.map((l, at) => (at === i ? { ...l, ...patch } : l));
      if (patch.to && next[i + 1] && (!next[i + 1].from || next[i + 1].from === list[i].to)) next[i + 1] = { ...next[i + 1], from: patch.to };
      for (let at = 1; at < next.length; at++) if (next[at].date < next[at - 1].date) next[at] = { ...next[at], date: next[at - 1].date };
      return next;
    });
    setError(null);
  };
  const addLeg = () =>
    setLegs((list) => {
      if (!list || list.length >= MAX_FLIGHT_LEGS) return list;
      const last = list[list.length - 1];
      return [...list, { from: last.to, to: "", date: toDay(addDays(parseDay(last.date), 3)) }];
    });
  const setTrip = (v: string) => {
    setError(null);
    if (v === "MULTI") {
      setRound(false);
      setRet(undefined);
      setLegs((list) => list ?? [{ from, to, date }, { from: to, to: "", date: toDay(addDays(parseDay(date), 3)) }]);
      return;
    }
    if (legs) {
      setFrom(legs[0].from);
      setTo(legs[0].to);
      setDate(legs[0].date);
      setLegs(null);
    }
    setRound(v === "ROUND");
    if (v === "ROUND" && !ret) setRet(toDay(addDays(parseDay(legs?.[0].date ?? date), 3)));
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (legs) {
      const bad = legs.findIndex((l) => !legReady(l));
      if (bad >= 0) return setError(`Choose two different places for flight ${bad + 1}.`);
      setError(null);
      return go(multiQuery(legs));
    }
    if (!from || !to) return setError("Choose where you're flying from and to.");
    if (from === to) return setError("Origin and destination can't be the same.");
    if (round && !ret) return setError("Pick a return date, or switch to one way.");
    setError(null);
    go({ from, to, date, returnDate: round && ret ? (ret < date ? date : ret) : undefined, pax, cabin, directOnly: direct || undefined });
  };

  /** On the results page the tick works at once, unless other changes still wait for Update. */
  const pickDirect = (on: boolean) => {
    setDirect(on);
    const now = current();
    if (!compact || !initial?.from || !now) return;
    if (flightSearchUrl({ ...now, directOnly: undefined }) === flightSearchUrl({ ...(initial as FlightSearch), directOnly: undefined })) go({ ...now, directOnly: on || undefined });
  };

  const onDepart = (d: string) => {
    setDate(d);
    if (ret && ret < d) setRet(toDay(addDays(parseDay(d), 2)));
  };

  const nonstop = (className?: string) => (
    <label className={cn("flex min-h-9 w-fit cursor-pointer items-center gap-2 text-sm font-semibold text-ink-700", className)}>
      <input type="checkbox" checked={direct} onChange={(e) => pickDirect(e.target.checked)} className="h-4.5 w-4.5 rounded accent-brand-600" />
      Non-stop flights only
    </label>
  );

  const s = flightSummary({ from: legs?.[0].from ?? from, to: legs?.[0].to ?? to, date: legs?.[0].date ?? date, returnDate: round ? ret : undefined, legs: legs ?? undefined, pax, cabin });

  const travellers = (className: string) => (
    <PopoverTile
      label={compact ? "Travellers" : "Travellers & class"}
      icon={<Users className="h-3.5 w-3.5" aria-hidden />}
      value={compact ? <Resp short={plural(totalPax, "traveller")} long={`${plural(totalPax, "traveller")}, ${CABIN_LABEL[cabin]}`} /> : plural(totalPax, "traveller")}
      sub={CABIN_LABEL[cabin]}
      compact={compact}
      title="Travellers & cabin class"
      className={className}
    >
      <div className="px-4 pt-1 pb-2">
        <div className="divide-y divide-ink-100">
          <Counter label="Adults" sub="12 years and above" value={pax.adults} min={1} max={9 - pax.children} onChange={(n) => setCount("adults", n)} />
          <Counter label="Children" sub="2 – 11 years" value={pax.children} min={0} max={9 - pax.adults} onChange={(n) => setCount("children", n)} />
          <Counter label="Infants" sub="Under 2 years, on lap" value={pax.infants} min={0} max={Math.min(4, pax.adults)} onChange={(n) => setCount("infants", n)} />
        </div>
        <p className="mt-1 text-xs text-ink-500">Up to 9 travellers per booking. One infant per adult.</p>
        <p className="mt-4 text-[11px] font-bold uppercase tracking-wider text-ink-500">Cabin class</p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {CABINS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCabin(c)}
              aria-pressed={cabin === c}
              className={cn(
                "h-11 rounded-xl border text-sm font-semibold transition",
                cabin === c ? "border-brand-500 bg-brand-50 text-brand-700" : "border-ink-200 text-ink-700 hover:border-ink-300",
              )}
            >
              {CABIN_LABEL[c]}
            </button>
          ))}
        </div>
      </div>
    </PopoverTile>
  );

  const place = (code: string, label: "From" | "To", onSelect: (k: string) => void) => {
    const a = airports.find(code);
    return (
      <PlacePicker
        label={label}
        icon={label === "From" ? <PlaneTakeoff className="h-3.5 w-3.5" aria-hidden /> : <PlaneLanding className="h-3.5 w-3.5" aria-hidden />}
        value={a ? a.city : undefined}
        sub={a ? `${a.code} · ${a.name}` : undefined}
        placeholder="City or airport"
        items={airportItems}
        onOpen={airports.load}
        emptyHint={airportHint}
        onSelect={onSelect}
        compact={compact}
      />
    );
  };

  const multiTiles = legs && (
    <div className="grid gap-2.5">
      {legs.map((l, i) => (
        <div key={i} className="grid grid-cols-2 items-stretch gap-2.5 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1.3fr)_minmax(0,1fr)_2.5rem]">
          {place(l.from, "From", (k) => setLeg(i, { from: k }))}
          {place(l.to, "To", (k) => setLeg(i, { to: k }))}
          <FareDateTile
            label={`Flight ${i + 1}`}
            icon={<CalendarDays className="h-3.5 w-3.5" aria-hidden />}
            value={l.date}
            min={i ? legs[i - 1].date : today}
            route={legReady(l) ? { from: l.from, to: l.to, cabin } : null}
            onChange={(d) => setLeg(i, { date: d })}
            compact={compact}
          />
          {legs.length > 2 ? (
            <button
              type="button"
              onClick={() => setLegs(legs.filter((_, at) => at !== i))}
              aria-label={`Remove flight ${i + 1}`}
              className="grid h-10 w-10 place-items-center self-center justify-self-end rounded-full border border-ink-200 text-ink-500 transition hover:border-rose-300 hover:text-rose-600"
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          ) : (
            <span aria-hidden />
          )}
        </div>
      ))}
      <div className="grid grid-cols-2 items-center gap-2.5">
        {legs.length < MAX_FLIGHT_LEGS ? (
          <button type="button" onClick={addLeg} className="inline-flex h-11 w-fit items-center gap-1.5 rounded-xl border border-ink-200 px-4 text-sm font-bold text-brand-700 transition hover:border-brand-300 hover:bg-brand-50">
            <Plus className="h-4 w-4" aria-hidden />
            Add flight
          </button>
        ) : (
          <p className="text-xs text-ink-500">Up to {MAX_FLIGHT_LEGS} flights per trip.</p>
        )}
        {travellers("")}
      </div>
      {compact && <SearchButton pending={pending} compact onIntent={() => prefetch()}>Update</SearchButton>}
    </div>
  );

  const tiles = multiTiles || (
    <div
      className={cn(
        "grid gap-2.5",
        compact
          ? "grid-cols-2 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.2fr)] md:gap-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.2fr)_auto]"
          : "grid-cols-2 lg:grid-cols-[minmax(0,2.1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.25fr)]",
      )}
    >
      {/* From / To with swap */}
      <div className={cn("relative col-span-2 grid gap-2.5 sm:grid-cols-2", compact ? "md:col-span-1 md:gap-2" : "lg:col-span-1")}>
        <PlacePicker
          label="From"
          icon={<PlaneTakeoff className="h-3.5 w-3.5" aria-hidden />}
          value={A ? (compact ? <Resp short={A.city} long={`${A.city} (${A.code})`} /> : A.city) : undefined}
          sub={A ? `${A.code} · ${A.name}` : undefined}
          placeholder="City or airport"
          items={airportItems}
          onOpen={airports.load}
          emptyHint={airportHint}
          onSelect={(k) => {
            setFrom(k);
            setError(null);
          }}
          option={nonstop()}
          compact={compact}
        />
        <PlacePicker
          label="To"
          icon={<PlaneLanding className="h-3.5 w-3.5" aria-hidden />}
          value={B ? (compact ? <Resp short={B.city} long={`${B.city} (${B.code})`} /> : B.city) : undefined}
          sub={B ? `${B.code} · ${B.name}` : undefined}
          placeholder="City or airport"
          items={airportItems}
          onOpen={airports.load}
          emptyHint={airportHint}
          onSelect={(k) => {
            setTo(k);
            setError(null);
          }}
          option={nonstop()}
          compact={compact}
          className="sm:[&>button]:pl-6"
        />
        <button
          type="button"
          onClick={swap}
          aria-label="Swap origin and destination"
          className={cn(
            "absolute z-10 grid h-10 w-10 place-items-center rounded-full border border-ink-200 bg-white text-brand-600 shadow-soft transition hover:border-brand-300 hover:text-brand-700",
            "right-5 top-1/2 -translate-y-1/2 sm:left-1/2 sm:right-auto sm:-translate-x-1/2",
            compact && "md:h-8 md:w-8",
          )}
        >
          <ArrowLeftRight className={cn("h-4 w-4 rotate-90 transition-transform duration-300 sm:rotate-0", spin && "rotate-[270deg] sm:rotate-180")} />
        </button>
      </div>

      <FareDateTile
        label="Departure"
        icon={<CalendarDays className="h-3.5 w-3.5" aria-hidden />}
        value={date}
        min={today}
        route={from && to && from !== to ? { from, to, cabin } : null}
        onChange={onDepart}
        compact={compact}
      />
      <FareDateTile
        label="Return"
        align="right"
        icon={<CalendarDays className="h-3.5 w-3.5" aria-hidden />}
        value={round ? ret : undefined}
        min={date}
        rangeStart={date}
        route={from && to && from !== to ? { from: to, to: from, cabin } : null}
        placeholder={compact ? "Add return" : "Add return"}
        onActivate={() => setRound(true)}
        onChange={(d) => {
          setRound(true);
          setRet(d);
          setError(null);
        }}
        onClear={() => {
          setRound(false);
          setRet(undefined);
        }}
        compact={compact}
      />
      {travellers(cn("col-span-2", compact ? "md:col-span-1" : "lg:col-span-1"))}
      {compact && <SearchButton pending={pending} compact className="col-span-2 md:col-span-4 lg:col-span-1" onIntent={() => prefetch()}>Update</SearchButton>}
    </div>
  );

  if (compact) {
    return (
      <CompactShell
        summary={
          <>
            <span className="block truncate text-sm font-extrabold text-ink-900">{s.route}</span>
            <span className="block text-xs leading-snug text-ink-500">
              {s.dates} · {s.pax}
              {initial?.directOnly ? " · Non-stop" : ""}
            </span>
          </>
        }
      >
        <form onSubmit={submit} className="rounded-2xl border border-ink-100 bg-white p-2 shadow-soft">
          {tiles}
          {nonstop("mt-1 px-2")}
          {error && <p role="alert" className="px-2 pt-2 text-sm font-medium text-rose-600">{error}</p>}
        </form>
      </CompactShell>
    );
  }

  return (
    <form onSubmit={submit}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Segmented
          label="Trip type"
          value={legs ? "MULTI" : round ? "ROUND" : "ONEWAY"}
          onChange={setTrip}
          options={[
            { value: "ONEWAY", label: "One way" },
            { value: "ROUND", label: "Round trip" },
            { value: "MULTI", label: "Multi-city" },
          ]}
        />
        {nonstop()}
      </div>
      {tiles}
      {error && (
        <p role="alert" className="mt-3 text-sm font-medium text-rose-600">
          {error}
        </p>
      )}
      <div className="mt-4 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-h-9 min-w-0 flex-wrap items-center gap-2">
          {recent.length > 0 && (
            <>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-ink-500">
                <History className="h-3.5 w-3.5" aria-hidden />
                Recent
              </span>
              {recent.slice(0, 4).map((r) => {
                const d = r.date >= today ? r.date : toDay(addDays(new Date(), 7));
                const rr = r.returnDate && r.returnDate >= d ? r.returnDate : undefined;
                // A multi-city trip from last time: dates gone by move forward, still in order.
                let after = d;
                const rl = r.legs?.map((l) => ({ ...l, date: (after = l.date >= after ? l.date : after) }));
                const q: FlightSearch = { ...r, date: rl?.[0].date ?? d, returnDate: rr, legs: rl };
                return (
                  <button
                    key={`${r.from}${r.to}${r.date}${r.returnDate ?? ""}${r.directOnly ? 1 : 0}${r.legs ? JSON.stringify(r.legs) : ""}`}
                    type="button"
                    onClick={() => go(q)}
                    onPointerEnter={() => prefetch(q)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-ink-200 bg-white px-3 text-xs font-semibold text-ink-700 transition hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700"
                  >
                    {rl ? tripRoute(rl) : `${r.from} ${rr ? "⇄" : "→"} ${r.to}`}
                    <span className="font-medium text-ink-400">· {fmtDate(q.date, { day: "numeric", month: "short" })}{r.directOnly ? " · Non-stop" : ""}</span>
                  </button>
                );
              })}
            </>
          )}
        </div>
        <SearchButton pending={pending} className="w-full sm:w-auto sm:min-w-48" onIntent={() => prefetch()}>
          Search flights
        </SearchButton>
      </div>
    </form>
  );
}
