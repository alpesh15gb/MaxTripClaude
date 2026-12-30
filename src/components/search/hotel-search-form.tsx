"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { BedDouble, CalendarDays, History, MapPin, Plus, Trash2 } from "lucide-react";
import { CITY_BY_CODE, searchCities, sellsCity } from "@/lib/providers/mock/data";
import type { HotelSearch } from "@/lib/providers/types";
import { hotelSearchQuery, hotelSearchUrl } from "@/lib/search-params";
import { prefetchSearch } from "@/lib/prefetch-client";
import { addDays, cn, fmtDate, nightsBetween, parseDay, toDay } from "@/lib/format";
import { CompactShell, Counter, DateTile, PlacePicker, PopoverTile, SearchButton, plural, type PlaceItem } from "./primitives";

/** An age is null until it is chosen. */
type Room = { adults: number; children: number; childAges: (number | null)[] };
const agesFor = (r: { children: number; childAges?: (number | null)[] }) => Array.from({ length: r.children }, (_, i) => r.childAges?.[i] ?? null);

const RECENT_KEY = "mt:recent-hotels";
function readRecent(): HotelSearch[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => x && typeof x.city === "string" && sellsCity(x.city)).slice(0, 5) : [];
  } catch {
    return [];
  }
}
function saveRecent(q: HotelSearch) {
  try {
    const key = (s: HotelSearch) => `${s.city}-${s.checkIn}-${s.checkOut}`;
    localStorage.setItem(RECENT_KEY, JSON.stringify([q, ...readRecent().filter((s) => key(s) !== key(q))].slice(0, 5)));
  } catch {
    /* storage may be unavailable (private mode) */
  }
}

const cityItems = (q: string): PlaceItem[] =>
  searchCities(q, 12).map((c) => ({ key: c.code, title: c.name, subtitle: `${c.state === c.name ? "" : `${c.state}, `}${c.country} · ${c.tagline}`, badge: c.country === "India" ? undefined : c.country }));

export function HotelSearchForm({ initial, compact }: { initial?: Partial<HotelSearch>; compact?: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const today = toDay(new Date());
  const [city, setCity] = useState(initial?.city ?? "GOA");
  const [checkIn, setCheckIn] = useState(initial?.checkIn && initial.checkIn >= today ? initial.checkIn : toDay(addDays(new Date(), 7)));
  const [checkOut, setCheckOut] = useState(initial?.checkOut && initial.checkOut > (initial.checkIn ?? today) ? initial.checkOut : toDay(addDays(parseDay(checkIn), 2)));
  const [rooms, setRooms] = useState<Room[]>(initial?.rooms?.length ? initial.rooms.map((r) => ({ adults: r.adults, children: r.children, childAges: agesFor(r) })) : [{ adults: 2, children: 0, childAges: [] }]);
  const [error, setError] = useState<string | null>(null);
  const [recent, setRecent] = useState<HotelSearch[]>([]);
  useEffect(() => setRecent(readRecent()), []);

  const c = CITY_BY_CODE[city];
  const guests = rooms.reduce((a, r) => a + r.adults + r.children, 0);
  const nights = nightsBetween(checkIn, checkOut);

  // Hotels charge, and sometimes refuse, children by age.
  const agesKnown = rooms.every((r) => r.childAges.every((a) => a !== null));

  // Start the hotel search once the shopper has changed something and paused, or reaches for Search.
  const touched = useRef(false);
  const prefetch = () => {
    if (city && checkOut > checkIn && agesKnown) prefetchSearch("hotel", hotelSearchQuery({ city, checkIn, checkOut, rooms: rooms as HotelSearch["rooms"], stars: initial?.stars }));
  };
  useEffect(() => {
    if (!touched.current) {
      touched.current = true;
      return;
    }
    const t = setTimeout(prefetch, 1200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [city, checkIn, checkOut, rooms]);

  const setRoom = (i: number, patch: Partial<Room>) => setRooms((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!city) return setError("Choose a city.");
    if (checkOut <= checkIn) return setError("Check-out must be after check-in.");
    if (!agesKnown) return setError("Open Rooms & guests and choose the age of each child. Hotels price rooms by it.");
    setError(null);
    const q: HotelSearch = { city, checkIn, checkOut, rooms: rooms as HotelSearch["rooms"], stars: initial?.stars };
    saveRecent(q);
    startTransition(() => router.push(hotelSearchUrl(q)));
  };
  // A recent search with past dates moves to the same length of stay from next week.
  const revive = (r: HotelSearch): HotelSearch => {
    if (r.checkIn >= today) return r;
    const n = Math.max(1, nightsBetween(r.checkIn, r.checkOut));
    const ci = toDay(addDays(new Date(), 7));
    return { ...r, checkIn: ci, checkOut: toDay(addDays(parseDay(ci), n)) };
  };
  const goRecent = (r: HotelSearch) => {
    const q = revive(r);
    saveRecent(q);
    startTransition(() => router.push(hotelSearchUrl(q)));
  };

  const tiles = (
    <div
      className={cn(
        "grid grid-cols-2 gap-2.5",
        compact ? "md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.2fr)_auto] md:gap-2" : "lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.2fr)]",
      )}
    >
      <PlacePicker
        label="City or destination"
        icon={<MapPin className="h-3.5 w-3.5" aria-hidden />}
        value={c?.name}
        sub={c ? `${c.state === c.name ? c.country : `${c.state}, ${c.country}`}` : undefined}
        placeholder="Where are you going?"
        items={cityItems}
        onSelect={(k) => {
          setCity(k);
          setError(null);
        }}
        compact={compact}
        listTitle="Popular destinations"
        emptyHint="We don't have that city yet. Try another nearby city."
        className={cn("col-span-2", compact ? "md:col-span-1" : "lg:col-span-1")}
      />
      <DateTile
        label="Check-in"
        icon={<CalendarDays className="h-3.5 w-3.5" aria-hidden />}
        value={checkIn}
        min={today}
        onChange={(d) => {
          setCheckIn(d);
          if (checkOut <= d) setCheckOut(toDay(addDays(parseDay(d), 1)));
        }}
        compact={compact}
      />
      <DateTile
        label={`Check-out${!compact ? ` · ${plural(nights, "night")}` : ""}`}
        icon={<CalendarDays className="h-3.5 w-3.5" aria-hidden />}
        value={checkOut}
        min={toDay(addDays(parseDay(checkIn), 1))}
        onChange={setCheckOut}
        compact={compact}
      />
      <PopoverTile
        label="Rooms & guests"
        icon={<BedDouble className="h-3.5 w-3.5" aria-hidden />}
        value={`${plural(rooms.length, "room")}, ${plural(guests, "guest")}`}
        sub={`${rooms.reduce((a, r) => a + r.adults, 0)} adults${rooms.some((r) => r.children) ? `, ${rooms.reduce((a, r) => a + r.children, 0)} children` : ""}`}
        compact={compact}
        title="Rooms & guests"
        className={cn("col-span-2", compact ? "md:col-span-1" : "lg:col-span-1")}
      >
        <div className="max-h-[60vh] overflow-y-auto px-4 pt-2 pb-2 sm:max-h-96">
          {rooms.map((r, i) => (
            <div key={i} className="border-b border-ink-100 py-2 last:border-0">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold uppercase tracking-wider text-brand-700">Room {i + 1}</p>
                {rooms.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setRooms((rs) => rs.filter((_, j) => j !== i))}
                    className="inline-flex h-9 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-rose-600 hover:bg-rose-50"
                    aria-label={`Remove room ${i + 1}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Remove
                  </button>
                )}
              </div>
              <Counter label="Adults" sub="13 years and above" value={r.adults} min={1} max={4} onChange={(n) => setRoom(i, { adults: n })} />
              <Counter label="Children" sub="0 – 12 years" value={r.children} min={0} max={3} onChange={(n) => setRoom(i, { children: n, childAges: agesFor({ children: n, childAges: r.childAges }) })} />
              {r.childAges.length > 0 && (
                <div className="grid grid-cols-3 gap-2 pb-3">
                  {r.childAges.map((age, k) => (
                    <label key={k} className="text-xs font-semibold text-ink-600">
                      Child {k + 1} age
                      <select
                        value={age ?? ""}
                        aria-label={`Room ${i + 1}, age of child ${k + 1}`}
                        onChange={(e) => {
                          setRoom(i, { childAges: r.childAges.map((x, m) => (m === k ? (e.target.value === "" ? null : Number(e.target.value)) : x)) });
                          setError(null);
                        }}
                        className={cn("mt-1 h-11 w-full rounded-xl border bg-white px-2 text-sm font-bold text-ink-900 focus:border-brand-500 focus:outline-none", age === null ? "border-amber-400" : "border-ink-200")}
                      >
                        <option value="">Choose</option>
                        {Array.from({ length: 13 }, (_, n) => (
                          <option key={n} value={n}>
                            {n === 0 ? "Under 1" : n}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
              )}
            </div>
          ))}
          {rooms.length < 6 && (
            <button
              type="button"
              onClick={() => setRooms((rs) => [...rs, { adults: 2, children: 0, childAges: [] }])}
              className="mt-2 inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-brand-300 text-sm font-bold text-brand-700 hover:bg-brand-50"
            >
              <Plus className="h-4 w-4" /> Add another room
            </button>
          )}
        </div>
      </PopoverTile>
      {compact && <SearchButton pending={pending} compact className="col-span-2 md:col-span-1" onIntent={prefetch}>Update</SearchButton>}
    </div>
  );

  if (compact) {
    return (
      <CompactShell
        summary={
          <>
            <span className="block truncate text-sm font-extrabold text-ink-900">{c?.name ?? "Hotels"}</span>
            <span className="block truncate text-xs text-ink-500">
              {fmtDate(checkIn, { day: "numeric", month: "short" })} – {fmtDate(checkOut, { day: "numeric", month: "short" })} · {plural(rooms.length, "room")}, {plural(guests, "guest")}
            </span>
          </>
        }
      >
        <form onSubmit={submit} className="rounded-2xl border border-ink-100 bg-white p-2 shadow-soft">
          {tiles}
          {error && <p role="alert" className="px-2 pt-2 text-sm font-medium text-rose-600">{error}</p>}
        </form>
      </CompactShell>
    );
  }

  return (
    <form onSubmit={submit}>
      <p className="mb-4 text-sm font-medium text-ink-500">Hotels, resorts and homestays with free cancellation on most stays.</p>
      {tiles}
      {error && <p role="alert" className="mt-3 text-sm font-medium text-rose-600">{error}</p>}
      <div className="mt-4 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-h-9 min-w-0 flex-wrap items-center gap-2">
          {recent.length > 0 && (
            <>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-ink-500">
                <History className="h-3.5 w-3.5" aria-hidden />
                Recent
              </span>
              {recent.slice(0, 4).map((r) => {
                const v = revive(r);
                return (
                  <button
                    key={`${r.city}${r.checkIn}${r.checkOut}`}
                    type="button"
                    onClick={() => goRecent(r)}
                    onPointerEnter={() => prefetchSearch("hotel", hotelSearchQuery(v))}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-ink-200 bg-white px-3 text-xs font-semibold text-ink-700 transition hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700"
                  >
                    {CITY_BY_CODE[r.city]?.name ?? r.city}
                    <span className="font-medium text-ink-400">
                      · {fmtDate(v.checkIn, { day: "numeric", month: "short" })} – {fmtDate(v.checkOut, { day: "numeric", month: "short" })}
                    </span>
                  </button>
                );
              })}
            </>
          )}
        </div>
        <SearchButton pending={pending} className="w-full sm:w-auto sm:min-w-48" onIntent={prefetch}>
          Search hotels
        </SearchButton>
      </div>
    </form>
  );
}
