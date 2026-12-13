import "server-only";
// Cached flight search on top of whichever supplier is active (TripJack live, or the sandbox).
import { cached, peek, warm, type CachePolicy, type Cached } from "@/lib/search-cache";
import { addDays, parseDay, toDay } from "@/lib/format";
import { flights, supplierMode, type FlightOption, type FlightSearch, type FlightSearchResult } from "@/lib/providers";

export const flightKey = (q: FlightSearch) =>
  ["F", supplierMode(), q.from, q.to, q.date, q.returnDate ?? "", q.cabin, q.pax.adults, q.pax.children, q.pax.infants, q.directOnly ? 1 : 0].join("|");

/** Shorter windows for flights in the next 3 days, where seats and fares move fastest. */
export function flightPolicy(q: Pick<FlightSearch, "date">): CachePolicy {
  const daysOut = (parseDay(q.date).getTime() - parseDay(toDay(new Date())).getTime()) / 86400000;
  const min = 60_000;
  const freshMin = Number(process.env.FLIGHT_CACHE_FRESH_MIN) || 5;
  const staleMin = Number(process.env.FLIGHT_CACHE_STALE_MIN) || 20;
  return daysOut <= 3 ? { freshMs: Math.min(2, freshMin) * min, staleMs: Math.min(6, staleMin) * min } : { freshMs: freshMin * min, staleMs: staleMin * min };
}

/* ---- Remember what each price id was, so an expired id can be found again in a fresh search ---- */

interface PriceMeta {
  fareKey: string;
  net: number;
}
const g = globalThis as unknown as { __mtPriceMeta?: Map<string, PriceMeta> };
const META: Map<string, PriceMeta> = (g.__mtPriceMeta ??= new Map());

export const fareKeyOf = (o: FlightOption, fareType: string, cabin: string) =>
  `${o.segments.map((s) => `${s.flightNo}@${s.depart}`).join(">")}#${fareType}#${cabin}`;

function remember(res: FlightSearchResult) {
  for (const o of [...res.onward, ...res.return]) {
    for (const f of o.fares) {
      META.delete(f.id);
      META.set(f.id, { fareKey: fareKeyOf(o, f.fareType, f.cabin), net: f.total });
    }
  }
  while (META.size > 40_000) META.delete(META.keys().next().value as string);
}

async function supplierSearch(q: FlightSearch) {
  const t0 = Date.now();
  const res = await flights().search(q);
  remember(res);
  const ms = Date.now() - t0;
  if (supplierMode() === "TRIPJACK") console.info(`[search] flights ${q.from}-${q.to} ${q.date}${q.returnDate ? "/" + q.returnDate : ""} ${ms}ms ${res.onward.length + res.return.length} options`);
  return res;
}

export function searchFlights(q: FlightSearch, opts: { fresh?: boolean } = {}): Promise<Cached<FlightSearchResult>> {
  return cached(flightKey(q), flightPolicy(q), () => supplierSearch(q), { bypass: opts.fresh });
}

/** Starts the search in the background (prefetch while the shopper is still on the form). */
export function warmFlights(q: FlightSearch) {
  return warm(flightKey(q), flightPolicy(q), () => supplierSearch(q));
}

/** Net total the shopper was shown for a price id, if we still remember it. */
export const shownNet = (priceId: string) => META.get(priceId)?.net;

/**
 * Price ids expire at the supplier after a while. When a review fails, search again without the cache
 * and pick the same flights and fare type, so the shopper doesn't have to start over.
 * Returns null when any of the picked fares can no longer be found.
 */
export async function rematchPriceIds(q: FlightSearch, priceIds: string[]): Promise<string[] | null> {
  const wanted = priceIds.map((id) => META.get(id)?.fareKey);
  if (wanted.some((k) => !k)) return null;
  const { value } = await searchFlights(q, { fresh: true });
  const byKey = new Map<string, string>();
  for (const o of [...value.onward, ...value.return]) for (const f of o.fares) byKey.set(fareKeyOf(o, f.fareType, f.cabin), f.id);
  const ids = wanted.map((k) => byKey.get(k!));
  return ids.every(Boolean) && ids.join(",") !== priceIds.join(",") ? (ids as string[]) : null;
}

/**
 * Cheapest net onward fare per day around the searched date, from searches already in the cache
 * (no extra supplier calls). Days nobody searched recently stay empty.
 */
export function cachedCalendar(q: FlightSearch, days: string[], maxAgeMs = 6 * 3600_000): Map<string, { net: number; option: FlightOption } | null> {
  const out = new Map<string, { net: number; option: FlightOption } | null>();
  for (const d of days) {
    const hit = peek<FlightSearchResult>(flightKey({ ...q, date: d, returnDate: undefined }), maxAgeMs);
    const cheapest = hit?.value.onward.reduce<FlightOption | null>((a, o) => (!a || o.fares[0].total < a.fares[0].total ? o : a), null);
    out.set(d, cheapest ? { net: cheapest.fares[0].total, option: cheapest } : null);
  }
  return out;
}

/** Days around a date, never before today. */
export function daysAround(date: string, before = 3, count = 7) {
  const today = toDay(new Date());
  let start = toDay(addDays(parseDay(date), -before));
  if (start < today) start = today;
  return Array.from({ length: count }, (_, i) => toDay(addDays(parseDay(start), i)));
}
