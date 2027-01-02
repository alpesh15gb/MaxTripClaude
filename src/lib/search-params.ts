// URL contract for every search page. Forms serialize with these, result pages parse with these.
import type { CabSearch, CabTripType, FlightSearch, HotelSearch, InsuranceSearch } from "@/lib/providers/types";
import { addDays, parseDay, toDay } from "@/lib/format";
import { CITY_BY_CODE, sellsCity } from "@/lib/providers/mock/data";

export type SP = Record<string, string | string[] | undefined> | URLSearchParams;
export const get = (sp: SP, k: string) => {
  if (sp instanceof URLSearchParams) return sp.get(k) ?? undefined;
  const v = sp[k];
  return Array.isArray(v) ? v[0] : v;
};
export const int = (v: string | undefined, d: number, min = 0, max = 9) => {
  const n = Number(v);
  return Number.isFinite(n) && v !== undefined && v !== "" ? Math.min(max, Math.max(min, Math.floor(n))) : d;
};
export const isDay = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && toDay(parseDay(s)) === s;
/** Free text from the address bar: one line of a sensible length. */
const line = (s: string | undefined, max: number) => s?.replace(/[\u0000-\u001f\u007f\s]+/g, " ").trim().slice(0, max) || undefined;
export const futureDay = (s: string | undefined, fallbackOffset: number) => {
  const today = toDay(new Date());
  return isDay(s) && s! >= today ? s! : toDay(addDays(new Date(), fallbackOffset));
};

/* Multi-city adds multi=DEL-BOM-YYYY-MM-DD_BOM-GOI-YYYY-MM-DD, with from, to and date repeating the first flight.
   Flights are read back by parseFlightSearch in ./flight-search-params, which needs the full airport list. */
export function flightSearchUrl(q: FlightSearch) {
  const p = new URLSearchParams({ from: q.from, to: q.to, date: q.date, ad: String(q.pax.adults), ch: String(q.pax.children), in: String(q.pax.infants), cabin: q.cabin });
  if (q.returnDate) p.set("ret", q.returnDate);
  if (q.directOnly) p.set("direct", "1");
  if (q.legs) p.set("multi", q.legs.map((l) => `${l.from}-${l.to}-${l.date}`).join("_"));
  return `/flights?${p}`;
}

/* /hotels?city=GOA&in=YYYY-MM-DD&out=YYYY-MM-DD&rooms=2-0,2-2-5.9&stars=4,5   (rooms: adults-children-children's ages) */
export function parseHotelSearch(sp: SP): HotelSearch | null {
  const city = get(sp, "city")?.toUpperCase();
  if (!city || !CITY_BY_CODE[city] || !sellsCity(city)) return null;
  const checkIn = futureDay(get(sp, "in"), 7);
  const outRaw = get(sp, "out");
  const checkOut = isDay(outRaw) && outRaw! > checkIn ? outRaw! : toDay(addDays(new Date(checkIn), 2));
  const rooms = (get(sp, "rooms") ?? "2-0")
    .split(",")
    .slice(0, 6)
    .map((r) => {
      const [a, c, ages = ""] = r.split("-");
      const children = int(c, 0, 0, 3);
      const childAges = ages.split(".").filter(Boolean).map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 17);
      // Hotels price and allow children by age, so ages only count when there is one for every child.
      return { adults: int(a, 2, 1, 4), children, ...(children && childAges.length === children ? { childAges } : {}) };
    });
  const stars = (get(sp, "stars") ?? "").split(",").map(Number).filter((n) => n >= 1 && n <= 5);
  return { city, checkIn, checkOut, rooms: rooms.length ? rooms : [{ adults: 2, children: 0 }], stars: stars.length ? stars : undefined };
}
export function hotelSearchQuery(q: HotelSearch) {
  const p = new URLSearchParams({ city: q.city, in: q.checkIn, out: q.checkOut, rooms: q.rooms.map((r) => `${r.adults}-${r.children}${r.childAges?.length ? "-" + r.childAges.join(".") : ""}`).join(",") });
  if (q.stars?.length) p.set("stars", q.stars.join(","));
  return p.toString();
}
export const hotelSearchUrl = (q: HotelSearch) => `/hotels?${hotelSearchQuery(q)}`;

/* /cabs?type=AIRPORT&from=...&fromId=...&to=...&toId=...&date=YYYY-MM-DD&time=HH:mm&ret=YYYY-MM-DD&rtime=HH:mm&hours=8&pax=2 */
export function parseCabSearch(sp: SP): CabSearch | null {
  const from = line(get(sp, "from"), 300);
  if (!from) return null;
  const type = (["AIRPORT", "ONEWAY", "ROUND", "HOURLY"].includes(get(sp, "type") ?? "") ? get(sp, "type") : "AIRPORT") as CabTripType;
  const hhmm = (v?: string) => (/^\d{2}:\d{2}$/.test(v ?? "") ? v! : undefined);
  const time = hhmm(get(sp, "time")) ?? "09:00";
  const date = futureDay(get(sp, "date"), 1);
  let returnDate: string | undefined;
  let returnTime: string | undefined;
  if (type === "ROUND") {
    const ret = get(sp, "ret");
    returnDate = isDay(ret) && ret! >= date ? ret! : toDay(addDays(new Date(date), 1));
    returnTime = hhmm(get(sp, "rtime")) ?? "18:00";
  }
  return {
    tripType: type,
    from,
    fromId: line(get(sp, "fromId"), 300),
    to: line(get(sp, "to"), 300),
    toId: line(get(sp, "toId"), 300),
    date,
    time,
    returnDate,
    returnTime,
    hours: type === "HOURLY" ? int(get(sp, "hours"), 8, 4, 12) : undefined,
    pax: int(get(sp, "pax"), 1, 1, 10),
  };
}
export function cabSearchUrl(q: CabSearch) {
  const p = new URLSearchParams({ type: q.tripType, from: q.from, date: q.date, time: q.time });
  if (q.fromId) p.set("fromId", q.fromId);
  if (q.to) p.set("to", q.to);
  if (q.toId) p.set("toId", q.toId);
  if (q.tripType === "ROUND" && q.returnDate) {
    p.set("ret", q.returnDate);
    if (q.returnTime) p.set("rtime", q.returnTime);
  }
  if (q.hours) p.set("hours", String(q.hours));
  if (q.pax && q.pax > 1) p.set("pax", String(q.pax));
  return `/cabs?${p}`;
}

/* /insurance?trip=INTERNATIONAL&dest=Dubai&start=YYYY-MM-DD&end=YYYY-MM-DD&ages=32,30 */
/** The trip in a link that may not say the travellers' ages. The price depends on them, so they are asked, never assumed. */
export function insuranceTrip(sp: SP): Omit<InsuranceSearch, "ages" | "travellers"> | null {
  const dest = line(get(sp, "dest"), 80);
  if (!dest) return null;
  const startDate = futureDay(get(sp, "start"), 7);
  const endRaw = get(sp, "end");
  const endDate = isDay(endRaw) && endRaw! >= startDate ? endRaw! : toDay(addDays(new Date(startDate), 6));
  return { tripType: "INTERNATIONAL", destination: dest, startDate, endDate };
}
export function parseInsuranceSearch(sp: SP): InsuranceSearch | null {
  const trip = insuranceTrip(sp);
  const ages = (get(sp, "ages") ?? "").split(",").map((a) => Math.floor(Number(a))).filter((n) => n > 0 && n < 100).slice(0, 9);
  return trip && ages.length ? { ...trip, travellers: ages.length, ages } : null;
}
export function insuranceSearchUrl(q: InsuranceSearch) {
  return `/insurance?${new URLSearchParams({ trip: q.tripType, dest: q.destination, start: q.startDate, end: q.endDate, ...(q.ages.length ? { ages: q.ages.join(",") } : {}) })}`;
}
