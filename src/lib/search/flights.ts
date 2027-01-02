import "server-only";
import { canSearchLive, takeLiveSearch, type Visitor } from "./limit";
// Cached flight search on top of whichever supplier is active (TripJack live, or the sandbox).
import { answeredAt, cached, peek, warm, type CachePolicy, type Cached } from "@/lib/search-cache";
import { db } from "@/lib/db";
import { addDays, parseDay, toDay } from "@/lib/format";
import { flights, searchLegs, supplierMode, type FlightOption, type FlightSearch, type FlightSearchResult } from "@/lib/providers";
import { enqueue } from "./background";
import { useSearchStore } from "./store";
import { recordFareDay } from "./fare-calendar";
import { allow } from "@/lib/rate-limit";

useSearchStore();

// "F3": answers saved under "F" were asked for without non-stop flights, and under "F2" listed some flights twice.
export const flightKey = (q: FlightSearch) =>
  ["F3", supplierMode(), q.from, q.to, q.date, q.returnDate ?? "", q.cabin, q.pax.adults, q.pax.children, q.pax.infants, q.directOnly ? 1 : 0, ...(q.legs ? [legsKey(q)] : [])].join("|");

const legsKey = (q: FlightSearch) => searchLegs(q).map((l) => `${l.from}-${l.to}-${l.date}`).join(",");

/** Every choice in an answer, whichever way it is listed. */
const allOptions = (res: FlightSearchResult) => [...res.onward, ...res.return, ...(res.legs?.flat() ?? [])];

/**
 * How long a search stays good, by how far away the flight is (the way Skyscanner and the big
 * Indian sites do it: fares for next week move far more than fares for next quarter).
 *   fresh: shown as is, no supplier call.
 *   stale: shown at once while a new search runs in the background; the page then updates itself.
 * Every price is checked again with TripJack at review, before any booking or payment.
 * FLIGHT_CACHE_FRESH_MIN / FLIGHT_CACHE_STALE_MIN, when set, cap these windows.
 */
const TIERS: [maxDaysOut: number, freshMin: number, staleMin: number][] = [
  [2, 2, 30],
  [7, 5, 120],
  [30, 10, 360],
  [Infinity, 20, 720],
];
export function flightPolicy(q: Pick<FlightSearch, "date"> & Partial<FlightSearch>): CachePolicy {
  const daysOut = (parseDay(q.date).getTime() - parseDay(toDay(new Date())).getTime()) / 86400000;
  const [, f, st] = TIERS.find(([max]) => daysOut <= max)!;
  const capF = Number(process.env.FLIGHT_CACHE_FRESH_MIN) || Infinity;
  const capS = Number(process.env.FLIGHT_CACHE_STALE_MIN) || Infinity;
  const min = 60_000;
  const freshMs = Math.min(f, capF) * min;
  return { freshMs, staleMs: Math.max(freshMs, Math.min(st, capS) * min), persist: true, onRestore: (v) => remember(v as FlightSearchResult, q.pax ? (q as FlightSearch) : undefined) };
}

/* ---- Remember what each price id was, so an expired id can be found again in a fresh search ---- */

interface PriceMeta {
  fareKey: string;
  net: number;
  /** The search this price was quoted for. */
  query?: string;
}
const g = globalThis as unknown as { __mtPriceMeta?: Map<string, PriceMeta> };
const META: Map<string, PriceMeta> = (g.__mtPriceMeta ??= new Map());

export const fareKeyOf = (o: FlightOption, fareType: string, cabin: string) =>
  `${o.segments.map((s) => `${s.flightNo}@${s.depart}`).join(">")}#${fareType}#${cabin}`;

/** Everything about a search that decides the price. */
const priceQuery = (q: FlightSearch) => [q.from, q.to, q.date, q.returnDate ?? "", q.cabin, q.pax.adults, q.pax.children, q.pax.infants, ...(q.legs ? [legsKey(q)] : [])].join("|");

function remember(res: FlightSearchResult, q?: FlightSearch) {
  const query = q && priceQuery(q);
  for (const o of allOptions(res)) {
    for (const f of o.fares) {
      META.delete(f.id);
      META.set(f.id, { fareKey: fareKeyOf(o, f.fareType, f.cabin), net: f.total, query });
    }
  }
  while (META.size > 40_000) META.delete(META.keys().next().value as string);
}

async function supplierSearch(q: FlightSearch) {
  const t0 = Date.now();
  const res = await flights().search(q);
  remember(res, q);
  void recordFareDay(q, res);
  const ms = Date.now() - t0;
  if (supplierMode() === "TRIPJACK") console.info(`[search] flights ${q.from}-${q.to} ${q.date}${q.returnDate ? "/" + q.returnDate : ""} ${ms}ms ${allOptions(res).length} options`);
  return res;
}

/** Pass the shopper as `visitor` so live calls are limited per visitor (cached answers never are). */
export function searchFlights(q: FlightSearch, opts: { fresh?: boolean; visitor?: Visitor | null } = {}): Promise<Cached<FlightSearchResult>> {
  const v = opts.visitor ?? null;
  const fetcher = () => {
    takeLiveSearch(v);
    return supplierSearch(q);
  };
  return cached(flightKey(q), flightPolicy(q), fetcher, { bypass: opts.fresh && canSearchLive(v) });
}

/** Starts the search in the background (prefetch while the shopper is still on the form). */
export function warmFlights(q: FlightSearch) {
  return warm(flightKey(q), flightPolicy(q), () => supplierSearch(q));
}

/** When the newest answer for this search came in, and whether a new one is on its way (no supplier call). */
export const flightAnsweredAt = (q: FlightSearch) => answeredAt(flightKey(q));

/* ---- Demand: what shoppers search, so the popular routes can be kept ready ---- */

export const routeId = (q: Pick<FlightSearch, "from" | "to" | "cabin">) => `${q.from}-${q.to}-${q.cabin}`;

/** Counts a shopper's search (one-way legs of it) for the popular-routes warm-up: once per visitor, route and day. Never throws. */
export async function recordRouteDemand(q: FlightSearch, visitor: Visitor | null = null) {
  for (const leg of searchLegs(q)) {
    const l = { from: leg.from, to: leg.to, cabin: q.cabin };
    const id = routeId(l);
    if (visitor && !visitor.keys.every(([k]) => allow(`demand:${k}:${id}`, k.startsWith("ip:") ? 20 : 1, 24 * 3600_000))) continue;
    await db.searchRoute
      .upsert({ where: { id }, create: { id, origin: l.from, dest: l.to, cabin: l.cabin, count: 1 }, update: { count: { increment: 1 }, lastAt: new Date() } })
      .catch(() => {});
  }
}

/** Most searched routes recently (for the warm-up). */
export async function popularRoutes(limit: number, sinceDays = 7) {
  return db.searchRoute.findMany({ where: { lastAt: { gte: new Date(Date.now() - sinceDays * 86400_000) } }, orderBy: { count: "desc" }, take: limit });
}

/**
 * After a shopper's search, fills the date strip: searches the days either side (one way, same
 * travellers) in the background queue, within the daily background budget.
 * SEARCH_NEIGHBOUR_DAYS (default 2) sets how many days each side; 0 turns it off.
 */
export function warmNeighbourDates(q: FlightSearch, visitor: Visitor | null = null) {
  const n = Math.min(3, Math.max(0, Number(process.env.SEARCH_NEIGHBOUR_DAYS ?? 2) || 0));
  if (!n || q.legs) return;
  const today = toDay(new Date());
  for (let i = 1; i <= n; i++) {
    for (const d of [i, -i]) {
      const date = toDay(addDays(parseDay(q.date), d));
      if (date < today) continue;
      const nq: FlightSearch = { ...q, date, returnDate: undefined };
      enqueue(flightKey(nq), () => warmFlights(nq), { visitor });
    }
  }
}

/** Net total the shopper was shown for a price id, if we still remember it. */
export const shownNet = (priceId: string) => META.get(priceId)?.net;

/** What each of these prices was, kept with a booking so it can be checked again after a restart has emptied the memory above. */
export function quotedFares(priceIds: string[]): QuotedFare[] | undefined {
  const list = priceIds.map((id) => META.get(id));
  return list.every(Boolean) ? list.map((m) => ({ fareKey: m!.fareKey, net: m!.net })) : undefined;
}
export interface QuotedFare { fareKey: string; net: number }

/** Puts back what a saved booking knows about its own prices. Only for prices read from our database. */
export function rememberQuoted(q: FlightSearch, priceIds: string[], quoted: QuotedFare[] | undefined) {
  if (quoted?.length !== priceIds.length) return;
  priceIds.forEach((id, i) => {
    if (!META.has(id)) META.set(id, { fareKey: quoted[i].fareKey, net: quoted[i].net, query: priceQuery(q) });
  });
}

/** True only when we remember quoting this price id for exactly this search (travellers, dates, route and cabin). */
export const pricedFor = (priceId: string, q: FlightSearch) => META.get(priceId)?.query === priceQuery(q);

/**
 * Price ids expire at the supplier after a while. When a review fails, search again without the cache
 * and pick the same flights and fare type, so the shopper doesn't have to start over.
 * Returns null when any of the picked fares can no longer be found.
 */
export async function rematchPriceIds(q: FlightSearch, priceIds: string[], visitor: Visitor | null = null): Promise<string[] | null> {
  const wanted = priceIds.map((id) => META.get(id)?.fareKey);
  if (wanted.some((k) => !k)) return null;
  const { value } = await searchFlights(q, { fresh: true, visitor });
  const byKey = new Map<string, string>();
  for (const o of allOptions(value)) for (const f of o.fares) byKey.set(fareKeyOf(o, f.fareType, f.cabin), f.id);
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
