import "server-only";
// Fare calendar: the cheapest one-way fare for one adult on each day of a route.
// TripJack has no low-fare calendar API, so, like Cleartrip and ixigo, we build it from fares we have
// already seen: every shopper search and every background search saves the day's cheapest fare
// (table FareDay). Days nobody searched recently stay blank ("tap to see"), and in live mode a few of
// them are searched in the background queue, inside the daily background budget that protects our
// TripJack look-to-book ratio. Every price is checked again with TripJack at review before payment.
import { db } from "@/lib/db";
import { addDays, parseDay, toDay } from "@/lib/format";
import { priceList } from "@/lib/pricing";
import { isDomestic } from "@/lib/providers/mock/data";
import { supplierMode, type Cabin, type FlightSearch, type FlightSearchResult } from "@/lib/providers";
import { enqueue } from "./background";
import type { Visitor } from "./limit";

export interface CalendarDay {
  date: string;
  /** Selling price for one adult, or null when we have no recent fare for the day. */
  price: number | null;
  airline?: string;
  /** When the fare was seen (ms). */
  at?: number;
}

const dayId = (from: string, to: string, cabin: string, date: string) => `${from}-${to}-${cabin}-${date}`;

/** How old a saved fare may be before the calendar leaves the day blank: near dates move faster. */
export function calendarMaxAgeMs(date: string, now = new Date()) {
  const out = (parseDay(date).getTime() - parseDay(toDay(now)).getTime()) / 86400000;
  const h = out <= 7 ? 12 : out <= 30 ? 36 : 96;
  return h * 3600_000;
}

/** Saves the cheapest one-way fare of a search answer. Never throws; round trips and direct-only searches are skipped. */
export async function recordFareDay(q: FlightSearch, res: FlightSearchResult) {
  if (q.returnDate || q.legs || q.directOnly || !res.onward.length) return;
  try {
    let best: { perAdult: number; airline: string } | null = null;
    for (const o of res.onward) {
      const f = o.fares[0];
      if (!f) continue;
      const per = f.perAdult || f.total / Math.max(1, q.pax.adults + q.pax.children);
      if (!best || per < best.perAdult) best = { perAdult: Math.round(per), airline: o.segments[0]?.airline ?? "" };
    }
    if (!best) return;
    const id = dayId(q.from, q.to, q.cabin, q.date);
    const data = { perAdult: best.perAdult, airline: best.airline, at: new Date() };
    await db.fareDay.upsert({ where: { id }, create: { id, origin: q.from, dest: q.to, cabin: q.cabin, date: q.date, ...data }, update: data });
    if (Math.random() < 0.02) await db.fareDay.deleteMany({ where: { date: { lt: toDay(new Date()) } } });
  } catch (e) {
    console.warn("[calendar] couldn't save fare:", (e as Error).message);
  }
}

export const calendarDays = (start: string, count: number) => Array.from({ length: count }, (_, i) => toDay(addDays(parseDay(start), i)));

/**
 * Prices for `count` days from `start` (never before today). `fill` is how a missing day gets searched:
 * the sandbox searches straight away (it costs nothing); live mode queues up to SEARCH_CALENDAR_FILL
 * (default 6) background searches per look, nearest days first.
 */
export async function fareCalendar(
  r: { from: string; to: string; cabin: Cabin },
  start: string,
  count: number,
  opts: { channel: "B2C" | "CORPORATE"; companyId?: string | null; fill?: (q: FlightSearch) => Promise<unknown>; visitor?: Visitor | null },
): Promise<CalendarDay[]> {
  const today = toDay(new Date());
  const days = calendarDays(start < today ? today : start, Math.min(62, Math.max(1, count)));
  const load = () => db.fareDay.findMany({ where: { origin: r.from, dest: r.to, cabin: r.cabin, date: { gte: days[0], lte: days.at(-1)! } } });
  let rows = await load();
  const fresh = (date: string) => {
    const row = rows.find((x) => x.date === date);
    return row && Date.now() - row.at.getTime() < calendarMaxAgeMs(date) ? row : null;
  };
  const missing = days.filter((d) => !fresh(d));
  if (missing.length && opts.fill) {
    const one = (date: string): FlightSearch => ({ from: r.from, to: r.to, date, pax: { adults: 1, children: 0, infants: 0 }, cabin: r.cabin });
    if (supplierMode() === "MOCK") {
      await Promise.all(missing.map((d) => opts.fill!(one(d)).catch(() => null)));
      rows = await load();
    } else {
      const cap = Math.max(0, Number(process.env.SEARCH_CALENDAR_FILL ?? 6) || 0);
      for (const d of missing.slice(0, cap)) enqueue(`CAL|${dayId(r.from, r.to, r.cabin, d)}`, () => opts.fill!(one(d)), { visitor: opts.visitor ?? null });
    }
  }
  const known = days.map((d) => fresh(d));
  const priced = known.filter((x): x is NonNullable<typeof x> => !!x);
  const sell = await priceList(
    priced,
    (x) => x.perAdult,
    (x) => ({ product: "FLIGHT", channel: opts.channel, companyId: opts.companyId ?? undefined, airline: x.airline, origin: r.from, destination: r.to, cabin: r.cabin, domestic: isDomestic(r.from, r.to) }),
  );
  const byDate = new Map(priced.map((x, i) => [x.date, { price: sell[i], airline: x.airline, at: x.at.getTime() }]));
  return days.map((date) => ({ date, price: null, ...byDate.get(date) }));
}
