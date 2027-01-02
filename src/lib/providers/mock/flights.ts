import { airportOf, utcOffset } from "@/lib/airports";
import { AIRLINES, isDomestic, type Airline } from "./data";
import { createHmac, timingSafeEqual } from "node:crypto";
import { deriveKey } from "@/lib/secret";
import { between, decodeRef, encodeRef, pick, rng } from "./rng";
import { searchLegs } from "../types";
import type {
  FareRuleItem,
  BookRequest,
  BookResult,
  Cabin,
  FareOption,
  FlightOption,
  FlightProvider,
  FlightReview,
  FlightSearch,
  FlightSearchResult,
  FlightSegment,
  Seat,
  SegmentSeatMap,
} from "../types";
import { SupplierError } from "../types";

function distanceKm(a: string, b: string) {
  const A = airportOf(a);
  const B = airportOf(b);
  if (!A || !B) return 1200;
  const R = 6371;
  const dLat = ((B.lat - A.lat) * Math.PI) / 180;
  const dLng = ((B.lng - A.lng) * Math.PI) / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos((A.lat * Math.PI) / 180) * Math.cos((B.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

const HUBS_DOMESTIC = ["DEL", "BOM", "BLR", "HYD"];
const HUBS_INTL = ["DXB", "DOH", "SIN", "AUH"];
const CABIN_MULT: Record<Cabin, number> = { ECONOMY: 1, PREMIUM_ECONOMY: 1.7, BUSINESS: 3.4, FIRST: 6 };

function iso(date: string, minutes: number) {
  const [y, m, d] = date.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 0, 0));
  dt.setUTCMinutes(dt.getUTCMinutes() + minutes);
  return dt.toISOString().slice(0, 16);
}

function blockTime(km: number) {
  return Math.round(km / 12.5 + 35); // ~750 km/h cruise plus taxi/climb
}

function airlinesFor(from: string, to: string): Airline[] {
  const dom = isDomestic(from, to);
  return AIRLINES.filter((a) => (dom ? a.domestic : a.intl));
}

/**
 * Sandbox price ids carry the search they were priced for, so they are signed: nobody can make one up
 * for fewer travellers or another date.
 */
const sign = (ref: string) => createHmac("sha256", deriveKey("price-ref")).update(ref).digest("base64url").slice(0, 27);
const signedRef = (obj: unknown) => {
  const ref = encodeRef(obj);
  return `${ref}.${sign(ref)}`;
};
const unsigned = (priceId: string) => priceId.split(".")[0];
function openRef<T>(priceId: string): T {
  const [ref, sig = ""] = priceId.split(".");
  const a = Buffer.from(sig);
  const b = Buffer.from(sign(ref));
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw new SupplierError("This fare is no longer available. Please search again.", "FARE_EXPIRED");
  return decodeRef<T>(ref);
}

function buildFares(r: () => number, base: number, q: FlightSearch, airline: Airline, optKey: string): FareOption[] {
  const pax = q.pax;
  const payingPax = pax.adults + pax.children * 0.85 + pax.infants * 0.12;
  const kinds = airline.lcc
    ? [
        { t: "Saver", m: 1, ref: false, chk: "15 kg", meal: false },
        { t: "Flexi", m: 1.16, ref: true, chk: "15 kg", meal: true },
        { t: "Super 6E", m: 1.32, ref: true, chk: "25 kg", meal: true },
      ]
    : [
        { t: "Value", m: 1, ref: false, chk: "15 kg", meal: true },
        { t: "Classic", m: 1.12, ref: true, chk: "25 kg", meal: true },
        { t: "Flex", m: 1.3, ref: true, chk: "35 kg", meal: true },
      ];
  if (airline.code !== "6E") kinds[2].t = airline.lcc ? "Max" : kinds[2].t;
  const count = r() > 0.3 ? 3 : 2;
  return kinds.slice(0, count).map((k, i) => {
    const perAdult = Math.round((base * k.m * CABIN_MULT[q.cabin]) / 10) * 10 - 1;
    const total = Math.round(perAdult * payingPax);
    const taxes = Math.round(total * 0.14 + 450 * (pax.adults + pax.children));
    return {
      id: signedRef({ k: optKey, f: i }),
      fareType: q.cabin === "ECONOMY" ? k.t : `${k.t}`,
      cabin: q.cabin,
      total: total + taxes,
      base: total,
      taxes,
      perAdult: perAdult + Math.round(taxes / Math.max(1, pax.adults + pax.children)),
      refundable: k.ref,
      cabinBaggage: q.cabin === "BUSINESS" || q.cabin === "FIRST" ? "2 x 7 kg" : "7 kg",
      checkinBaggage: q.cabin === "BUSINESS" ? "35 kg" : q.cabin === "FIRST" ? "40 kg" : k.chk,
      seatsLeft: (r() > 0.6 && r(), undefined), // no made-up "seats left"; the draws keep the other sample values the same
      mealIncluded: k.meal,
      changeFee: k.ref ? (i === 2 ? 0 : 2250) : 3250,
      cancelFee: k.ref ? (i === 2 ? 0 : 3000) : undefined,
    };
  });
}

/** "O" out, "R" back, "L0-", "L1-"… the flights of a multi-city trip. */
function generate(q: FlightSearch, from: string, to: string, date: string, dir: string): FlightOption[] {
  const seed = `${from}-${to}-${date}-${q.cabin}`;
  const r = rng(seed);
  const km = distanceKm(from, to);
  const dom = isDomestic(from, to);
  const carriers = airlinesFor(from, to);
  const n = dom ? between(r, 16, 26) : between(r, 10, 16);
  const baseFare = dom ? 1800 + km * 3.1 : 6500 + km * 3.6;
  // closer travel dates cost more
  const daysOut = Math.max(0, Math.round((new Date(date).getTime() - Date.now()) / 86400000));
  const urgency = daysOut < 3 ? 1.65 : daysOut < 7 ? 1.3 : daysOut < 21 ? 1.08 : 0.95;
  const opts: FlightOption[] = [];

  for (let i = 0; i < n; i++) {
    const airline = pick(r, carriers);
    const stops = km < 700 ? (r() > 0.88 ? 1 : 0) : r() > (dom ? 0.62 : 0.45) ? 1 : 0;
    if (q.directOnly && stops) continue;
    const depMin = between(r, 0, 23) * 60 + pick(r, [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55]);
    const segs: FlightSegment[] = [];
    const key = `${dir}${i}`;
    const depUtc = depMin - Math.round(utcOffset(from, date) * 60); // minutes from local midnight, expressed in UTC
    if (!stops) {
      const dur = blockTime(km) + between(r, -10, 15);
      segs.push(seg(r, airline, from, to, date, depUtc, dur, `${key}s0`));
    } else {
      const hubs = (dom ? HUBS_DOMESTIC : HUBS_INTL).filter((h) => h !== from && h !== to);
      const hub = pick(r, hubs);
      const d1 = blockTime(distanceKm(from, hub));
      const lay = between(r, 55, 260);
      const d2 = blockTime(distanceKm(hub, to));
      const s1 = seg(r, airline, from, hub, date, depUtc, d1, `${key}s0`);
      s1.layoverMin = lay;
      const s2 = seg(r, airline, hub, to, date, depUtc + d1 + lay, d2, `${key}s1`);
      segs.push(s1, s2);
    }
    const durationMin = segs.reduce((a, s) => a + s.durationMin + (s.layoverMin ?? 0), 0);
    const priceJitter = 0.82 + r() * 0.45;
    const base = baseFare * urgency * priceJitter * (airline.lcc ? 0.93 : 1.12) * (stops ? 0.9 : 1);
    opts.push({
      id: key,
      segments: segs,
      stops,
      durationMin,
      isLcc: airline.lcc,
      fares: buildFares(r, base, q, airline, `${encodeRef({ ...q, from, to, date })}|${key}`),
    });
  }
  return opts.sort((a, b) => a.fares[0].total - b.fares[0].total);
}

function seg(r: () => number, airline: Airline, from: string, to: string, date: string, depUtcMin: number, dur: number, id: string): FlightSegment {
  const A = airportOf(from);
  const B = airportOf(to);
  return {
    id,
    airline: airline.code,
    airlineName: airline.name,
    flightNo: `${airline.code} ${between(r, 101, 2999)}`,
    from,
    fromCity: A?.city ?? from,
    fromTerminal: ["DEL", "BOM", "BLR", "DXB", "SIN", "LHR"].includes(from) ? `T${between(r, 1, 3)}` : undefined,
    to,
    toCity: B?.city ?? to,
    toTerminal: ["DEL", "BOM", "BLR", "DXB", "SIN", "LHR"].includes(to) ? `T${between(r, 1, 3)}` : undefined,
    depart: iso(date, depUtcMin + Math.round(utcOffset(from, date) * 60)),
    arrive: iso(date, depUtcMin + dur + Math.round(utcOffset(to, date) * 60)),
    durationMin: dur,
    aircraft: pick(r, airline.lcc ? ["A320neo", "A321neo", "B737 MAX 8", "ATR 72"] : ["A320neo", "B787-8", "A350-900", "B777-300ER"]),
  };
}

export function findFare(priceId: string) {
  const { k, f } = openRef<{ k: string; f: number }>(priceId);
  const [qRef, key] = k.split("|");
  const q = decodeRef<FlightSearch & { from: string; to: string; date: string }>(qRef);
  const dir = /^L\d-/.exec(key)?.[0] ?? (key.startsWith("R") ? "R" : "O");
  const list = generate(q, q.from, q.to, q.date, dir);
  const option = list.find((o) => o.id === key);
  const fare = option?.fares[f];
  if (!option || !fare) throw new SupplierError("This fare is no longer available. Please search again.", "FARE_EXPIRED");
  return { q, dir, option, fare };
}

/** The picked fares must be exactly what was searched: same route, dates, cabin and travellers. */
function checkPicks(picks: ReturnType<typeof findFare>[], s: FlightSearch) {
  const legs = searchLegs(s).map((l, i) => ({ ...l, dir: s.legs ? `L${i}-` : i ? "R" : "O" }));
  const ok =
    picks.length === legs.length &&
    picks.every(({ q, dir }, i) => {
      const l = legs[i];
      return dir === l.dir && q.from === l.from && q.to === l.to && q.date === l.date && q.cabin === s.cabin && q.pax.adults === s.pax.adults && q.pax.children === s.pax.children && q.pax.infants === s.pax.infants;
    });
  if (!ok) throw new SupplierError("This fare doesn't match your search. Please search again.", "FARE_EXPIRED");
}

/**
 * Sandbox seat map shaped like the real cabins: ATR 2-2, narrow-body 3-3 (A–C | D–F), wide-body 3-3-3.
 * Row 13 is skipped as many airlines do, exit rows have extra legroom, the front costs more and some
 * back-row middle seats are free. Seeded by the flight, so the same seats stay taken for a booking.
 */
export function mockSeatMap(s: FlightSegment): SegmentSeatMap {
  const craft = (s.aircraft ?? "A320").toUpperCase();
  const atr = craft.includes("ATR");
  const wide = /787|350|777|330|380/.test(craft);
  const letters = atr ? ["A", "C", "D", "F"] : wide ? ["A", "B", "C", "D", "E", "F", "G", "H", "K"] : ["A", "B", "C", "D", "E", "F"];
  const aisleAfter = atr ? [2] : wide ? [3, 6] : [3];
  const labels = Array.from({ length: atr ? 18 : craft.includes("321") ? 39 : wide ? 34 : 31 }, (_, i) => i + 1).filter((n) => n !== 13);
  const exitRows = atr ? [1] : craft.includes("321") ? [1, 12, 25] : wide ? [1, 16] : [1, 12, 14];
  const r = rng(`${s.flightNo}|${s.depart}|${s.from}${s.to}`);
  const seats: Seat[] = [];
  labels.forEach((label, ri) => {
    letters.forEach((letter, ci) => {
      const col = ci + 1;
      const window = ci === 0 || ci === letters.length - 1;
      const aisle = aisleAfter.includes(col) || aisleAfter.includes(col - 1);
      const middle = !window && !aisle;
      const legroom = exitRows.includes(label);
      const back = ri >= labels.length - 4;
      const amount = legroom
        ? label === 1
          ? 1500
          : 1250
        : label <= 5
          ? middle ? 450 : 650
          : label <= 11
            ? middle ? 250 : 350
            : back || (middle && ri > labels.length / 2)
              ? 0
              : middle ? 150 : 250;
      // Front and window seats go first.
      const takenChance = 0.22 + (label <= 5 ? 0.25 : 0) + (window ? 0.12 : 0) - (amount === 0 ? 0.05 : 0);
      seats.push({ code: `${label}${letter}`, seatNo: `${label}${letter}`, row: ri + 1, col, amount, booked: r() < takenChance, legroom, aisle });
    });
  });
  return { segmentId: s.id, flightNo: s.flightNo, from: s.from, to: s.to, aircraft: s.aircraft, rows: labels.length, cols: letters.length, seats };
}

export const mockFlights: FlightProvider = {
  name: "MOCK",
  async search(q) {
    if (!airportOf(q.from) || !airportOf(q.to)) throw new SupplierError("Unknown airport code", "BAD_REQUEST");
    if (q.from === q.to) throw new SupplierError("Origin and destination must differ", "BAD_REQUEST");
    // Multi-city: a list for each flight of the trip, as TripJack answers a domestic one.
    if (q.legs) {
      return { onward: [], return: [], legs: q.legs.map((l, i) => generate(q, l.from, l.to, l.date, `L${i}-`)), searchedAt: new Date().toISOString() };
    }
    const res: FlightSearchResult = {
      onward: generate(q, q.from, q.to, q.date, "O"),
      return: q.returnDate ? generate(q, q.to, q.from, q.returnDate, "R") : [],
      searchedAt: new Date().toISOString(),
    };
    return res;
  },
  async review(priceIds, search) {
    const picks = priceIds.map(findFare);
    if (search) checkPicks(picks, search);
    if (!picks.length) throw new SupplierError("Please pick a flight first.", "BAD_REQUEST");
    const first = picks[0];
    // Combine onward + return into one review (TripJack does the same with multiple priceIds).
    const multi = first.dir.startsWith("L");
    const option = { ...first.option, segments: picks.flatMap((p, i) => (multi ? p.option.segments.map((s) => ({ ...s, leg: i })) : p.option.segments)) };
    const fare: typeof first.fare = {
      ...first.fare,
      total: picks.reduce((a, p) => a + p.fare.total, 0),
      base: picks.reduce((a, p) => a + p.fare.base, 0),
      taxes: picks.reduce((a, p) => a + p.fare.taxes, 0),
    };
    const r = rng(priceIds.map(unsigned).join(","));
    // ~1 in 12 reviews re-prices slightly, like real inventory does
    const changed = r() > 0.92;
    const total = changed ? Math.round(fare.total * 1.035) : fare.total;
    const intl = picks.some((p) => !isDomestic(p.q.from, p.q.to));
    const review: FlightReview = {
      supplierRef: `TJS${Math.floor(r() * 9e11 + 1e11)}`,
      priceId: priceIds.join(","),
      option,
      fare,
      total,
      priceChanged: changed,
      oldTotal: changed ? fare.total : undefined,
      sessionSeconds: 900,
      addons: {
        baggage: [
          { code: "XBAG5", label: "Extra 5 kg", amount: 2250 },
          { code: "XBAG10", label: "Extra 10 kg", amount: 4500 },
          { code: "XBAG15", label: "Extra 15 kg", amount: 6750 },
        ],
        meals: [
          { code: "VGML", label: "Veg meal combo", amount: 400 },
          { code: "NVML", label: "Non-veg meal combo", amount: 450 },
          { code: "JNML", label: "Jain meal", amount: 400 },
        ],
      },
      requires: { passport: intl, dob: intl, gst: false },
      seatSelection: true,
    };
    return review;
  },
  async seatMap(_ref, option) {
    return option.segments.map(mockSeatMap);
  },
  async book(req: BookRequest): Promise<BookResult> {
    const r = rng(req.supplierRef);
    const pnr = Array.from({ length: 6 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.floor(r() * 32)]).join("");
    return {
      ok: true,
      supplierRef: req.supplierRef,
      status: "CONFIRMED",
      pnr,
      ticketNumbers: req.travellers.filter((t) => t.type !== "INFANT").map(() => `098${Math.floor(r() * 9e9 + 1e9)}`),
    };
  },
  async fareRules(_priceId, ctx) {
    const f = ctx.fare;
    const items: FareRuleItem[] = f?.refundable === false
      ? [{ kind: "CANCELLATION", amount: undefined, text: "Non-refundable fare. Only airport taxes are returned." }, { kind: "DATE_CHANGE", amount: f?.changeFee ?? 3250, window: "More than 2 hours before departure" }]
      : [
          { kind: "CANCELLATION", window: "More than 3 days before departure", amount: Math.round((f?.cancelFee ?? 3000) * 0.75) },
          { kind: "CANCELLATION", window: "Between 2 hours and 3 days before departure", amount: f?.cancelFee ?? 3000 },
          { kind: "DATE_CHANGE", window: "More than 2 hours before departure", amount: f?.changeFee ?? 2250, text: "Plus any difference in fare." },
          { kind: "NO_SHOW", text: "Within 2 hours of departure or not flying: only airport taxes are returned." },
        ];
    return { routes: [{ route: ctx.route ?? "", items }] };
  },
  async cancelQuote(_ref, ctx) {
    // Sandbox: the airline keeps ₹3,000 a passenger (₹0 on the flexible fare), never more than was paid.
    const it = ctx.itinerary as { fare?: { cancelFee?: number; refundable?: boolean }; search?: { pax?: { adults?: number; children?: number } } } | undefined;
    const seats = (it?.search?.pax?.adults ?? 1) + (it?.search?.pax?.children ?? 0);
    const charges = it?.fare?.refundable === false ? ctx.paid : Math.min(ctx.paid, (it?.fare?.cancelFee ?? 3000) * seats);
    return { charges, refund: Math.max(0, ctx.paid - charges) };
  },
  async cancel(ref) {
    return { ok: true, pending: true, amendmentId: `AMD-${ref}`, message: "Cancellation sent to the airline (sandbox)" };
  },
  async cancelStatus() {
    return { state: "DONE" as const };
  },
  async status(ref) {
    return { ok: true, supplierRef: ref, status: "CONFIRMED" };
  },
};
