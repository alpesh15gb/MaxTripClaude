// The search a booking is started from comes back from the browser, so nothing in it is trusted: every
// field is checked against the same limits the search forms use before anything is priced.
import { z } from "zod";
import { MAX_FLIGHT_LEGS, type CabSearch, type FlightSearch, type HotelSearch, type InsuranceSearch, type Product } from "@/lib/providers/types";
import { sellsCity, sellsRoute } from "@/lib/providers/mock/data";
import { OFFER } from "@/lib/site/offer";
import { addDays, nightsBetween, parseDay, toDay } from "@/lib/format";

const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((s) => toDay(parseDay(s)) === s) // a real date: no 30 February
  // One day of slack for shoppers whose clock is behind the server's.
  .refine((s) => s >= toDay(addDays(new Date(), -1)) && s <= toDay(addDays(new Date(), 730)));
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const int = (min: number, max: number) => z.number().int().min(min).max(max);
const text = (max: number) => z.string().trim().min(1).max(max);
const iata = z.string().regex(/^[A-Z]{3}$/);

const flight = z
  .object({
    from: iata,
    to: iata,
    date: day,
    returnDate: day.optional(),
    pax: z.object({ adults: int(1, 9), children: int(0, 8), infants: int(0, 4) }),
    cabin: z.enum(["ECONOMY", "PREMIUM_ECONOMY", "BUSINESS", "FIRST"]),
    directOnly: z.boolean().optional(),
    legs: z.array(z.object({ from: iata, to: iata, date: day }).refine((l) => l.from !== l.to)).min(2).max(MAX_FLIGHT_LEGS).optional(),
  })
  // Multi-city: the top fields are the first flight's, and the flights run in date order.
  .refine((q) => !q.legs || (!q.returnDate && q.legs[0].from === q.from && q.legs[0].to === q.to && q.legs[0].date === q.date && q.legs.every((l, i) => !i || l.date >= q.legs![i - 1].date)))
  .refine((q) => q.from !== q.to)
  .refine((q) => q.pax.adults + q.pax.children <= 9 && q.pax.infants <= q.pax.adults)
  .refine((q) => !q.returnDate || q.returnDate >= q.date);

const hotel = z
  .object({
    city: text(40),
    checkIn: day,
    checkOut: day,
    rooms: z
      .array(z.object({ adults: int(1, 4), children: int(0, 3), childAges: z.array(int(0, 17)).max(3).optional() }))
      .min(1)
      .max(6),
    stars: z.array(int(1, 5)).max(5).optional(),
  })
  .refine((q) => q.checkOut > q.checkIn && nightsBetween(q.checkIn, q.checkOut) <= 90);

const cab = z
  .object({
    tripType: z.enum(["AIRPORT", "ONEWAY", "ROUND", "HOURLY"]),
    from: text(300),
    to: text(300).optional(),
    fromId: text(500).optional(),
    toId: text(500).optional(),
    date: day,
    time,
    returnDate: day.optional(),
    returnTime: time.optional(),
    hours: int(4, 12).optional(),
    pax: int(1, 10).optional(),
  })
  .refine((q) => (q.tripType === "HOURLY" ? q.hours !== undefined : q.hours === undefined))
  .refine((q) => (q.tripType === "ROUND" ? !!q.returnDate && q.returnDate >= q.date : true));

const insurance = z
  .object({
    tripType: z.enum(["DOMESTIC", "INTERNATIONAL"]),
    destination: text(200),
    startDate: day,
    endDate: day,
    travellers: int(1, 9),
    ages: z.array(int(0, 99)).min(1).max(9),
  })
  .refine((q) => q.ages.length === q.travellers)
  .refine((q) => q.endDate >= q.startDate);

export interface SearchOf {
  FLIGHT: FlightSearch;
  HOTEL: HotelSearch;
  CAB: CabSearch;
  INSURANCE: InsuranceSearch;
}
const SCHEMA = { FLIGHT: flight, HOTEL: hotel, CAB: cab, INSURANCE: insurance };

/** Whether the site sells this at the moment (see lib/site/offer). */
export function sold(product: string, search: { from?: string; to?: string; city?: string } | object): boolean {
  const q = search as { from?: string; to?: string; city?: string };
  if (product === "INSURANCE") return OFFER.insurance;
  if (product === "FLIGHT") {
    const legs = (search as { legs?: { from: string; to: string }[] }).legs;
    return legs ? legs.every((l) => sellsRoute(l.from, l.to)) : sellsRoute(q.from ?? "", q.to ?? "");
  }
  // The sandbox and TripJack both list hotels under our own city codes.
  if (product === "HOTEL") return OFFER.international || sellsCity(q.city ?? "");
  return true;
}

/** The checked search, or null when it isn't one our search pages could have made. */
export function checkedSearch<P extends Product>(product: P, raw: unknown): SearchOf[P] | null {
  let value = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  const r = SCHEMA[product].safeParse(value);
  return r.success && sold(product, r.data) ? (r.data as SearchOf[P]) : null;
}
