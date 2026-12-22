// URL contract for every search page. Forms serialize with these, result pages parse with these.
import type { Cabin, CabSearch, CabTripType, FlightSearch, HotelSearch, InsuranceSearch } from "@/lib/providers/types";
import { addDays, parseDay, toDay } from "@/lib/format";
import { AIRPORT_BY_CODE, CITY_BY_CODE } from "@/lib/providers/mock/data";

type SP = Record<string, string | string[] | undefined> | URLSearchParams;
const get = (sp: SP, k: string) => {
  if (sp instanceof URLSearchParams) return sp.get(k) ?? undefined;
  const v = sp[k];
  return Array.isArray(v) ? v[0] : v;
};
const int = (v: string | undefined, d: number, min = 0, max = 9) => {
  const n = Number(v);
  return Number.isFinite(n) && v !== undefined && v !== "" ? Math.min(max, Math.max(min, Math.floor(n))) : d;
};
const isDay = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && toDay(parseDay(s)) === s;
/** Free text from the address bar: one line of a sensible length. */
const line = (s: string | undefined, max: number) => s?.replace(/[\u0000-\u001f\u007f\s]+/g, " ").trim().slice(0, max) || undefined;
const futureDay = (s: string | undefined, fallbackOffset: number) => {
  const today = toDay(new Date());
  return isDay(s) && s! >= today ? s! : toDay(addDays(new Date(), fallbackOffset));
};

/* /flights?from=DEL&to=BOM&date=YYYY-MM-DD&ret=YYYY-MM-DD&ad=1&ch=0&in=0&cabin=ECONOMY&direct=1 */
export function parseFlightSearch(sp: SP): FlightSearch | null {
  const from = get(sp, "from")?.toUpperCase();
  const to = get(sp, "to")?.toUpperCase();
  // Only airports we know: the codes go into cache keys, saved rows and live supplier calls.
  if (!from || !to || from === to || !AIRPORT_BY_CODE[from] || !AIRPORT_BY_CODE[to]) return null;
  const date = futureDay(get(sp, "date"), 7);
  const retRaw = get(sp, "ret");
  const returnDate = isDay(retRaw) && retRaw! >= date ? retRaw : undefined;
  const cabin = (["ECONOMY", "PREMIUM_ECONOMY", "BUSINESS", "FIRST"].includes(get(sp, "cabin") ?? "") ? get(sp, "cabin") : "ECONOMY") as Cabin;
  const adults = int(get(sp, "ad"), 1, 1, 9);
  return {
    from,
    to,
    date,
    returnDate,
    cabin,
    pax: { adults, children: int(get(sp, "ch"), 0, 0, 9 - adults), infants: Math.min(adults, int(get(sp, "in"), 0, 0, 4)) },
    directOnly: get(sp, "direct") === "1",
  };
}
export function flightSearchUrl(q: FlightSearch) {
  const p = new URLSearchParams({ from: q.from, to: q.to, date: q.date, ad: String(q.pax.adults), ch: String(q.pax.children), in: String(q.pax.infants), cabin: q.cabin });
  if (q.returnDate) p.set("ret", q.returnDate);
  if (q.directOnly) p.set("direct", "1");
  return `/flights?${p}`;
}

/* /hotels?city=GOA&in=YYYY-MM-DD&out=YYYY-MM-DD&rooms=2-0,2-1&stars=4,5   (rooms: adults-children per room) */
export function parseHotelSearch(sp: SP): HotelSearch | null {
  const city = get(sp, "city")?.toUpperCase();
  if (!city || !CITY_BY_CODE[city]) return null;
  const checkIn = futureDay(get(sp, "in"), 7);
  const outRaw = get(sp, "out");
  const checkOut = isDay(outRaw) && outRaw! > checkIn ? outRaw! : toDay(addDays(new Date(checkIn), 2));
  const rooms = (get(sp, "rooms") ?? "2-0")
    .split(",")
    .slice(0, 6)
    .map((r) => {
      const [a, c] = r.split("-");
      return { adults: int(a, 2, 1, 4), children: int(c, 0, 0, 3) };
    });
  const stars = (get(sp, "stars") ?? "").split(",").map(Number).filter((n) => n >= 1 && n <= 5);
  return { city, checkIn, checkOut, rooms: rooms.length ? rooms : [{ adults: 2, children: 0 }], stars: stars.length ? stars : undefined };
}
export function hotelSearchQuery(q: HotelSearch) {
  const p = new URLSearchParams({ city: q.city, in: q.checkIn, out: q.checkOut, rooms: q.rooms.map((r) => `${r.adults}-${r.children}`).join(",") });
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
export function parseInsuranceSearch(sp: SP): InsuranceSearch | null {
  const dest = line(get(sp, "dest"), 80);
  if (!dest) return null;
  const startDate = futureDay(get(sp, "start"), 7);
  const endRaw = get(sp, "end");
  const endDate = isDay(endRaw) && endRaw! >= startDate ? endRaw! : toDay(addDays(new Date(startDate), 6));
  const ages = (get(sp, "ages") ?? "30").split(",").map((a) => Math.floor(Number(a))).filter((n) => n > 0 && n < 100).slice(0, 9);
  return { tripType: "INTERNATIONAL", destination: dest, startDate, endDate, travellers: ages.length || 1, ages: ages.length ? ages : [30] };
}
export function insuranceSearchUrl(q: InsuranceSearch) {
  return `/insurance?${new URLSearchParams({ trip: q.tripType, dest: q.destination, start: q.startDate, end: q.endDate, ages: q.ages.join(",") })}`;
}
