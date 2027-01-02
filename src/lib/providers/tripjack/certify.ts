// TripJack's certification (UAT) test cases for flights and hotels, run against their TEST servers only.
// Each case goes through the same provider code the website books with, and what is sent and answered
// is written one folder per case, which is how TripJack asks for the logs.
// Run it with deploy/vps/tripjack-certify.sh (see scripts/tripjack-certify.ts).
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { addDays, toDay } from "@/lib/format";
import {
  isUncertain,
  returnPairOk,
  tripWays,
  type BookRequest,
  type BookResult,
  type BookTraveller,
  type FareOption,
  type FlightOption,
  type FlightReview,
  type FlightSearch,
  type FlightSearchResult,
  type FlightSegment,
  type HotelReview,
  type HotelSearch,
  type SupplierError,
} from "../types";
import { tripjackBase, tripjackKey } from "./account";
import { tripjackFlights } from "./flights";
import { hotelHost } from "./hotel-client";
import { CANCEL_UNANSWERED, tripjackHotels, warmHotelStatic } from "./hotels";
import { recordTripjack, type WireCall } from "./record";

/* ---------------- what the person running it fills in ---------------- */

export interface CertifyConfig {
  /** Where TripJack sends the test vouchers, and a 10 digit Indian mobile number. */
  contact: { email: string; phone: string };
  /** A PAN for the hotel cases that send one. Left empty, those cases are skipped. */
  pan?: string;
  /** A company PAN, for hotel case 13. */
  corporatePan?: string;
  /** For international flights and hotels that ask for a passport. */
  passport?: { number: string; expiry: string; issued?: string; nationality?: string };
  /** For hotel case 12: a guest who isn't Indian. countryId is the country's two letter code, like GB, or TripJack's id for it. */
  foreign?: { countryId: string; passportNumber: string; passportExpiry: string };
  /** For the flight cases booked with GST. */
  gst?: { number: string; name: string; email: string; phone: string; address: string };
  daysAhead?: number;
  /** Check-in for the hold that is left to cancel itself: close, so TripJack's deadline comes soon. */
  holdDaysAhead?: number;
  domesticCities?: string[];
  intlCities?: string[];
}

export function checkConfig(c: CertifyConfig): string[] {
  const out: string[] = [];
  if (!/^\S+@\S+\.\S+$/.test(c.contact?.email ?? "")) out.push("contact.email is missing");
  if (!/^\d{10}$/.test(c.contact?.phone ?? "")) out.push("contact.phone must be 10 digits");
  for (const k of ["pan", "corporatePan"] as const) if (c[k] && !/^[A-Z]{5}\d{4}[A-Z]$/.test(c[k]!)) out.push(`${k} isn't shaped like a PAN (5 letters, 4 digits, 1 letter, in capitals)`);
  for (const [name, v] of [["passport.expiry", c.passport?.number ? c.passport.expiry : undefined], ["foreign.passportExpiry", c.foreign?.passportNumber ? c.foreign.passportExpiry : undefined]] as const)
    if (v !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(v)) out.push(`${name} must be written YYYY-MM-DD`);
  return out;
}

/** The run books and cancels, so it refuses every server but TripJack's test ones. */
export function assertTestServers() {
  for (const url of [tripjackBase(), hotelHost("hms"), hotelHost("booker")]) {
    const u = new URL(url);
    if (u.protocol !== "https:" || !/^apitest(-hms|-hotel-booker)?\.tripjack\.com$/.test(u.hostname))
      throw new Error(`${u.host} is not a TripJack test server. The certification run only works on the test servers.`);
  }
}

/** Between two tries, so TripJack doesn't see a burst. Tests set it to 0. */
export const certifyPace = { gap: 700, tries: 6, picks: 15, hotelsPerCity: 10, reviewsPerCase: 25, poll: 5000, polls: 36, cancelWait: 60000 };
const sleep = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));

/* ---------------- the cases ---------------- */

type Stops = "direct" | "connecting";
export interface FlightCase {
  no: string;
  kind: "oneway" | "roundtrip" | "multicity";
  legs: [string, string][];
  /** Adults, children, infants. */
  pax: [number, number, number];
  /** What each leg must be. */
  stops: Stops[];
  gst?: boolean;
  /** Pick extra baggage and a meal. */
  ssr?: boolean;
  /** Take a Special Return fare pair when TripJack offers one. */
  special?: boolean;
}

export const FLIGHT_CASES: FlightCase[] = [
  { no: "1", kind: "oneway", legs: [["DEL", "BOM"]], pax: [1, 0, 0], stops: ["direct"] },
  { no: "2", kind: "oneway", legs: [["DEL", "BOM"]], pax: [1, 0, 0], stops: ["connecting"], gst: true },
  { no: "3", kind: "oneway", legs: [["DEL", "DXB"]], pax: [2, 2, 0], stops: ["direct"], ssr: true },
  { no: "4", kind: "oneway", legs: [["BOM", "SIN"]], pax: [2, 2, 0], stops: ["connecting"], gst: true },
  { no: "5", kind: "oneway", legs: [["MAA", "DMK"]], pax: [3, 2, 0], stops: ["direct"] },
  { no: "6a", kind: "oneway", legs: [["DXB", "BKK"]], pax: [5, 3, 2], stops: ["direct"] },
  { no: "6b", kind: "oneway", legs: [["DXB", "BKK"]], pax: [5, 3, 2], stops: ["connecting"] },
  { no: "7", kind: "roundtrip", legs: [["DEL", "BOM"], ["BOM", "DEL"]], pax: [1, 0, 0], stops: ["direct", "connecting"], special: true },
  { no: "8", kind: "roundtrip", legs: [["DEL", "BOM"], ["BOM", "DEL"]], pax: [3, 2, 0], stops: ["direct", "direct"], special: true },
  { no: "9", kind: "roundtrip", legs: [["DEL", "BOM"], ["BOM", "DEL"]], pax: [5, 3, 2], stops: ["connecting", "connecting"] },
  { no: "10", kind: "roundtrip", legs: [["DEL", "DXB"], ["DXB", "DEL"]], pax: [2, 2, 0], stops: ["direct", "direct"], ssr: true },
  { no: "11", kind: "multicity", legs: [["DEL", "BOM"], ["BOM", "BLR"], ["BLR", "DEL"]], pax: [5, 3, 1], stops: ["connecting", "connecting", "connecting"] },
  { no: "12", kind: "multicity", legs: [["DEL", "DXB"], ["DXB", "BOM"]], pax: [4, 2, 2], stops: ["direct", "connecting"] },
];

type HotelStep = "instant" | "autoHold" | "holdConfirm" | "holdCancel" | "cancelFree" | "cancelLate" | "policy";
export interface HotelCase {
  no: number;
  title: string;
  step: HotelStep;
  intl?: boolean;
  /** Adults and children of each room. */
  rooms: [number, number][];
  pan?: "same" | "corporate";
  foreign?: boolean;
}

const FIVE_ROOMS: [number, number][] = [[1, 2], [2, 1], [1, 1], [1, 0], [1, 0]];
const THREE_ROOMS: [number, number][] = [[2, 2], [3, 1], [2, 1]];

export const HOTEL_CASES: HotelCase[] = [
  { no: 1, title: "Hold left to cancel itself", step: "autoHold", rooms: [[1, 0]] },
  { no: 2, title: "Instant booking", step: "instant", rooms: [[4, 2]] },
  { no: 3, title: "Hold, then confirm", step: "holdConfirm", rooms: THREE_ROOMS },
  { no: 4, title: "Book within the free cancellation time and cancel", step: "cancelFree", rooms: FIVE_ROOMS },
  { no: 5, title: "Book outside the free cancellation time and cancel", step: "cancelLate", intl: true, rooms: [[4, 2]] },
  { no: 6, title: "Cancel a hold without confirming", step: "holdCancel", intl: true, rooms: THREE_ROOMS },
  { no: 7, title: "Instant booking, international", step: "instant", intl: true, rooms: FIVE_ROOMS },
  { no: 8, title: "Instant booking, international", step: "instant", intl: true, rooms: [[3, 0], [3, 0]] },
  { no: 9, title: "Cancellation policy shown on the site", step: "policy", rooms: [[2, 0]] },
  { no: 10, title: "Same PAN for all rooms", step: "instant", rooms: [[2, 1], [2, 0]], pan: "same" },
  { no: 11, title: "Same PAN for all guests", step: "instant", rooms: [[2, 1]], pan: "same" },
  { no: 12, title: "Passport, guest who isn't Indian", step: "instant", rooms: [[2, 1]], foreign: true },
  { no: 13, title: "Company PAN", step: "instant", rooms: [[2, 1]], pan: "corporate" },
];

/* ---------------- guests ---------------- */

const MEN = ["Arjun", "Rohan", "Vikram", "Karan", "Nikhil", "Siddharth", "Aditya", "Rahul", "Manish", "Deepak", "Varun", "Gaurav", "Harsh", "Akash", "Pranav", "Sameer", "Tarun", "Vivek", "Ankit", "Mohit"];
const WOMEN = ["Priya", "Neha", "Ananya", "Kavita", "Pooja", "Shreya", "Divya", "Meera", "Sneha", "Ritika", "Isha", "Nandini", "Swati", "Tanvi", "Aditi", "Kriti", "Anjali", "Radhika", "Simran", "Bhavna"];
const LAST = ["Sharma", "Mehta", "Iyer", "Nair", "Kapoor", "Reddy", "Bose", "Joshi", "Menon", "Gupta", "Desai", "Rao", "Malhotra", "Banerjee", "Kulkarni"];

const shuffled = <T>(list: T[]) => list.map((v) => [Math.random(), v] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
const yearsBefore = (date: string, years: number, months = 3) => {
  const d = new Date(`${date}T00:00:00`);
  d.setFullYear(d.getFullYear() - years);
  d.setMonth(d.getMonth() - months);
  return toDay(d);
};

/** Real-looking names (TripJack turns down "Test" or "TBA"), different on every run so a rerun isn't a duplicate. */
export function guests(types: BookTraveller["type"][], travelDate: string): BookTraveller[] {
  const men = shuffled(MEN);
  const women = shuffled(WOMEN);
  const last = shuffled(LAST)[0];
  return types.map((type, i) => {
    const man = i % 2 === 0;
    const firstName = (man ? men : women)[Math.floor(i / 2)];
    const title = type === "ADULT" ? (man ? "Mr" : "Ms") : man ? "Master" : "Miss";
    const dob = type === "ADULT" ? yearsBefore(travelDate, 28 + i) : type === "CHILD" ? yearsBefore(travelDate, 6 + (i % 4)) : yearsBefore(travelDate, 0, 10);
    return { type, title, firstName, lastName: last, dob };
  });
}

/* ---------------- the log files ---------------- */

const FLIGHT_FILES: [string, string][] = [
  ["/fms/v1/air-search-all", "Search"],
  ["/fms/v1/review", "Review"],
  ["/fms/v1/seat", "Seat"],
  ["/oms/v1/air/book", "Booking"],
  ["/oms/v1/booking-details", "BookingDetail"],
  ["/oms/v1/air/amendment/amendment-charges", "CancellationCharges"],
  ["/oms/v1/air/amendment/submit-amendment", "Cancellation"],
  ["/oms/v1/air/amendment/amendment-details", "CancellationDetail"],
];

const pretty = (s: string) => {
  try {
    return JSON.stringify(JSON.parse(s), null, 2);
  } catch {
    return s;
  }
};
const write = (dir: string, name: string, text: string) => {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${name}.json`), text);
};
/** The request laid out for reading; the answer exactly as it came. */
const pair = (dir: string, name: string, c: WireCall | undefined, suffix: [string, string] = [" Request", " Response"]) => {
  if (!c) return;
  write(dir, name + suffix[0], c.request === undefined ? JSON.stringify({ method: c.method, path: c.path }, null, 2) : pretty(c.request));
  write(dir, name + suffix[1], c.response);
};
const lastOf = (calls: WireCall[], path: string | ((p: string) => boolean)) =>
  [...calls].reverse().find((c) => (typeof path === "string" ? c.path.split("?")[0] === path : path(c.path)));

export function writeFlightLogs(dir: string, calls: WireCall[]) {
  for (const [path, name] of FLIGHT_FILES) pair(dir, name, lastOf(calls, path), ["Request", "Response"]);
}

export function writeHotelLogs(dir: string, calls: WireCall[]) {
  const isCancel = (c: WireCall) => c.path.startsWith("/oms/v3/hotel/cancel-booking/");
  const firstCancel = calls.findIndex(isCancel);
  // A cancellation can be sent a second time: the logs show the one that was answered.
  const cancelAt = calls.map(isCancel).lastIndexOf(true);
  const before = firstCancel < 0 ? calls : calls.slice(0, firstCancel);
  pair(dir, "TJ test Hotel Search", lastOf(calls, "/hms/v3/hotel/listing"));
  pair(dir, "TJ test hotelDetail-search", lastOf(calls, "/hms/v3/hotel/pricing"));
  const review = lastOf(calls, "/hms/v3/hotel/review");
  pair(dir, "TJ test Hotel review", review);
  if (review) {
    // The review answer is where TripJack states the policy; it is repeated on its own for their checklist.
    const req = JSON.parse(review.request ?? "{}") as Record<string, unknown>;
    const option = (JSON.parse(review.response || "{}") as { option?: { optionId?: string; cancellation?: unknown } }).option;
    write(dir, "TJ test Hotel cancellation policy Request", JSON.stringify({ hid: req.hid, optionId: req.optionId, reviewHash: req.reviewHash, _note: "The policy is part of the review answer" }, null, 2));
    write(dir, "TJ test Hotel cancellation policy Response", JSON.stringify({ hid: req.hid, optionId: option?.optionId ?? req.optionId, cancellationPolicy: option?.cancellation ?? null }, null, 2));
  }
  const books = calls.filter((c) => c.path === "/oms/v3/hotel/book");
  const paid = (c: WireCall) => !!(JSON.parse(c.request ?? "{}") as { paymentInfos?: unknown }).paymentInfos;
  pair(dir, "TJ test Hotel Hold", books.find((c) => !paid(c)));
  pair(dir, "TJ test Hotel Book", books.find(paid));
  pair(dir, "TJ test Hotel Confirm Hold Booking", lastOf(calls, "/oms/v3/hotel/confirm-book"));
  pair(dir, "TJ test hotel booking detail", lastOf(before, "/oms/v3/hotel/booking-details"));
  if (cancelAt >= 0) {
    pair(dir, "TJ Test Hotel Cancel", calls[cancelAt]);
    const after = lastOf(calls.slice(cancelAt), "/oms/v3/hotel/booking-details");
    if (after) write(dir, "TJ test hotel detail after cancel Response", after.response);
  }
}

/** Every call in order, for working out why a case didn't go through. */
function writeAll(dir: string, calls: WireCall[]) {
  rmSync(dir, { recursive: true, force: true });
  calls.forEach((c, i) => pair(dir, `${String(i + 1).padStart(2, "0")} ${c.path.split("?")[0].split("/").slice(-2).join("-")}`, c));
}

/* ---------------- results ---------------- */

export interface CaseResult {
  outcome: "DONE" | "SKIPPED" | "FAILED";
  bookingId?: string;
  note?: string;
}
export interface MadeBooking {
  product: "FLIGHT" | "HOTEL";
  case: string;
  bookingId: string;
  amount: number;
  pax?: { adults: number; children: number; infants: number };
  /** Left alone by "cancel": TripJack is meant to cancel it. */
  leave?: boolean;
  cancelled?: boolean;
}
export interface Results {
  flights: Record<string, CaseResult>;
  hotels: Record<string, CaseResult>;
  bookings: MadeBooking[];
}

const readResults = (out: string): Results => {
  const file = join(out, "results.json");
  return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as Results) : { flights: {}, hotels: {}, bookings: [] };
};

/** No guest details here: this is the part to read out or paste to someone. */
export function summary(r: Results): string {
  const rows = (title: string, m: Record<string, CaseResult>) =>
    Object.entries(m)
      .sort(([a], [b]) => parseInt(a) - parseInt(b) || a.localeCompare(b))
      .map(([no, x]) => `| ${title} ${no} | ${x.outcome} | ${x.bookingId ?? ""} | ${(x.note ?? "").replace(/[|\n]/g, " ")} |`);
  return ["| Case | Outcome | Booking id | Note |", "|---|---|---|---|", ...rows("Flight", r.flights), ...rows("Hotel", r.hotels)].join("\n") + "\n";
}

function save(out: string, r: Results) {
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "results.json"), JSON.stringify(r, null, 2));
  writeFileSync(join(out, "README.md"), `# TripJack certification logs\n\n${summary(r)}`);
}

class Skip extends Error {}

/* ---------------- flights ---------------- */

const flightFolder = (c: FlightCase) => {
  const [a, ch, i] = c.pax;
  const route = [...new Set(c.legs.flat())].join("-");
  const how = [...new Set(c.stops)].map((s) => s.toUpperCase()).join("-AND-");
  return join("flights", c.kind, `case-${c.no}-${route}-${a}A${ch ? `-${ch}C` : ""}${i ? `-${i}I` : ""}-${how}`);
};

const stopsOf = (way: FlightSegment[]): Stops => (way.length > 1 || way.some((s) => s.techStops) ? "connecting" : "direct");
const fits = (o: FlightOption, want: Stops[]) => {
  const ways = tripWays(o.segments);
  return ways.length === want.length && ways.every((w, i) => stopsOf(w) === want[i]);
};
/**
 * The flights to try, best first, each with the fare to ask for. TripJack often can't confirm a fare it
 * has just listed, so one airline or one kind of fare mustn't use up every try: airlines take turns, then
 * each flight's next fare. Fares with too few seats for the party are passed over, unless none is left.
 */
function choices(list: FlightOption[], seats: number): { option: FlightOption; fare: FareOption }[] {
  const byAirline = new Map<string, FlightOption[]>();
  for (const o of list) {
    const key = airlinesOf(o).join("+");
    byAirline.set(key, [...(byAirline.get(key) ?? []), o]);
  }
  const inTurn: FlightOption[] = [];
  for (let n = 0; [...byAirline.values()].some((l) => l[n]); n++) for (const l of byAirline.values()) if (l[n]) inTurn.push(l[n]);
  const take = (wanted: (f: FareOption) => boolean) => {
    // A Special Return fare is only sold with its partner, so it is paired separately.
    const fares = inTurn.map((option) => ({ option, fares: option.fares.filter((f) => !f.returnPair && wanted(f)) }));
    const out: { option: FlightOption; fare: FareOption }[] = [];
    for (let n = 0; fares.some((x) => x.fares[n]); n++) for (const x of fares) if (x.fares[n]) out.push({ option: x.option, fare: x.fares[n] });
    return out;
  };
  const roomy = take((f) => f.seatsLeft === undefined || f.seatsLeft >= seats);
  return (roomy.length ? roomy : take(() => true)).slice(0, certifyPace.picks);
}
const airlinesOf = (o: FlightOption) => [...new Set(o.segments.map((s) => s.airline))];

/** The price ids worth trying for a case, best first. */
export function flightPicks(c: FlightCase, res: FlightSearchResult): { priceIds: string[]; special: boolean; airlines: string[] }[] {
  const picks: ReturnType<typeof flightPicks> = [];
  const add = (parts: ({ option: FlightOption; fare: FareOption } | undefined)[]) => {
    if (!parts.every(Boolean)) return;
    picks.push({ priceIds: parts.map((p) => p!.fare.id), special: parts.some((p) => !!p!.fare.returnPair), airlines: parts.flatMap((p) => airlinesOf(p!.option)) });
  };
  // Infants sit on a lap.
  const seats = c.pax[0] + c.pax[1];
  if (res.legs) {
    const lists = res.legs.map((l, i) => choices(l.filter((o) => fits(o, [c.stops[i]])), seats));
    for (let n = 0; n < certifyPace.picks; n++) add(lists.map((l) => l[n % l.length]));
  } else if (res.return.length) {
    const out = res.onward.filter((o) => fits(o, [c.stops[0]]));
    const back = res.return.filter((o) => fits(o, [c.stops[1]]));
    const later = (a: FlightOption, b: FlightOption) => b.segments[0].depart > a.segments[a.segments.length - 1].arrive;
    if (c.special) {
      for (const a of out) {
        for (const f of a.fares.filter((x) => x.returnPair)) {
          for (const b of back.filter((x) => later(a, x))) {
            const g = b.fares.find((x) => returnPairOk(f.returnPair, x.returnPair));
            if (!g) continue;
            add([{ option: a, fare: f }, { option: b, fare: g }]);
            break;
          }
        }
        if (picks.length >= 2) break;
      }
    }
    const returns = choices(back, seats);
    for (const [i, a] of choices(out, seats).entries()) {
      const after = returns.filter((b) => later(a.option, b.option));
      add([a, after[i % after.length]]);
    }
  } else {
    for (const choice of choices(res.onward.filter((x) => fits(x, c.stops)), seats)) add([choice]);
  }
  const seen = new Set<string>();
  return picks.filter((p) => !seen.has(p.priceIds.join()) && !!seen.add(p.priceIds.join()));
}

function flightSearch(c: FlightCase, cfg: CertifyConfig, later = 0): FlightSearch {
  const ahead = (cfg.daysAhead ?? 45) + later;
  const day = (i: number) => toDay(addDays(new Date(), ahead + i * 4));
  const [adults, children, infants] = c.pax;
  const [from, to] = c.legs[0];
  return {
    from,
    to,
    date: day(0),
    pax: { adults, children, infants },
    cabin: "ECONOMY",
    directOnly: c.stops.every((s) => s === "direct"),
    ...(c.kind === "roundtrip" ? { returnDate: day(1) } : {}),
    ...(c.kind === "multicity" ? { legs: c.legs.map(([f, t], i) => ({ from: f, to: t, date: day(i) })) } : {}),
  };
}

function flightRequest(c: FlightCase, cfg: CertifyConfig, q: FlightSearch, review: FlightReview): { request: BookRequest; note: string[] } {
  const note: string[] = [];
  const types: BookTraveller["type"][] = [...Array<"ADULT">(q.pax.adults).fill("ADULT"), ...Array<"CHILD">(q.pax.children).fill("CHILD"), ...Array<"INFANT">(q.pax.infants).fill("INFANT")];
  let travellers = guests(types, q.date);
  if (review.requires.passport) {
    const p = cfg.passport;
    if (!p?.number) throw new Skip("needs a passport in the settings file");
    travellers = travellers.map((t) => ({ ...t, passportNo: p.number, passportExpiry: p.expiry, ...(p.issued ? { passportIssue: p.issued } : {}), nationality: p.nationality || "IN" }));
  }
  let extras = 0;
  if (c.ssr) {
    for (const list of ["baggage", "meals"] as const) {
      const first = new Map(review.addons[list].filter((a) => a.segmentId).map((a) => [a.segmentId!, a] as const).reverse());
      if (!first.size) {
        note.push(`no ${list === "meals" ? "meals" : "extra baggage"} offered`);
        continue;
      }
      travellers = travellers.map((t) => {
        if (t.type === "INFANT") return t;
        for (const a of first.values()) extras += a.amount;
        return { ...t, [list === "meals" ? "meals" : "bags"]: [...first.values()].map((a) => ({ segmentId: a.segmentId!, code: a.code })) };
      });
    }
  }
  const wantsGst = c.gst || review.requires.gst;
  if (wantsGst && !cfg.gst?.number) throw new Skip("needs GST details in the settings file");
  return {
    note,
    request: {
      supplierRef: review.supplierRef,
      amount: Math.round((review.total + extras) * 100) / 100,
      travellers,
      contact: { ...cfg.contact, name: `${travellers[0].firstName} ${travellers[0].lastName}` },
      ...(wantsGst ? { gst: cfg.gst } : {}),
      extra: { emergencyContact: !!review.requires.emergencyContact },
    },
  };
}

/** TripJack often answers that a fare has just gone, so later dates are searched afresh. */
const LATER_DAYS = [0, 9, 23, 37];

/** The first fare TripJack still has when asked to review it. */
async function reviewedFare(c: FlightCase, cfg: CertifyConfig): Promise<{ q: FlightSearch; special: boolean; review: FlightReview }> {
  let lastError: unknown;
  let tried = 0;
  const airlines = new Set<string>();
  for (const later of LATER_DAYS) {
    const q = flightSearch(c, cfg, later);
    let picks: ReturnType<typeof flightPicks>;
    try {
      picks = flightPicks(c, await tripjackFlights.search(q));
    } catch (e) {
      lastError = e;
      continue;
    }
    for (const [i, pick] of picks.entries()) {
      await sleep(certifyPace.gap);
      let review: FlightReview;
      try {
        review = await tripjackFlights.review(pick.priceIds, q);
      } catch (e) {
        lastError = e;
        tried++;
        for (const a of pick.airlines) airlines.add(a);
        continue;
      }
      // Try another fare for one that sells the extras.
      if (c.ssr && !review.addons.baggage.length && !review.addons.meals.length && i < Math.min(picks.length, certifyPace.tries) - 1) continue;
      return { q, special: pick.special, review };
    }
  }
  if (tried) throw new Error(`${(lastError as Error).message} (${tried} fares tried, airlines ${[...airlines].join(", ")})`);
  throw lastError ?? new Error(`TripJack listed no ${c.stops.join(" + ")} flights for these dates`);
}

async function runFlightCase(c: FlightCase, cfg: CertifyConfig, made: (b: MadeBooking) => void): Promise<CaseResult> {
  const { q, special, review } = await reviewedFare(c, cfg);
  const { request, note } = flightRequest(c, cfg, q, review);
  if (review.seatSelection) await tripjackFlights.seatMap!(review.supplierRef, review.option).catch(() => note.push("seat map not given"));
  made({ product: "FLIGHT", case: c.no, bookingId: review.supplierRef, amount: request.amount, pax: q.pax });
  const booked = await settled(tripjackFlights.status!, review.supplierRef, await tripjackFlights.book(request));
  if (c.special && !special) note.push("no Special Return pair offered, booked an ordinary fare");
  if (booked.status === "PENDING") note.push("ticketing still in progress at TripJack");
  else if (booked.status !== "CONFIRMED") note.push(booked.message ?? booked.status);
  return { outcome: booked.status === "FAILED" ? "FAILED" : "DONE", bookingId: review.supplierRef, note: note.join("; ") || undefined };
}

/* ---------------- hotels ---------------- */

const hotelFolder = (no: number | string) => join("hotels", `Test Case ${no}`);

function hotelSearch(c: HotelCase, cfg: CertifyConfig, city: string): HotelSearch {
  const ahead = c.step === "autoHold" ? (cfg.holdDaysAhead ?? 4) : (cfg.daysAhead ?? 45);
  return {
    city,
    checkIn: toDay(addDays(new Date(), ahead)),
    checkOut: toDay(addDays(new Date(), ahead + 1)),
    rooms: c.rooms.map(([adults, children]) => ({ adults, children, ...(children ? { childAges: [6, 8, 10].slice(0, children) } : {}) })),
    ...(c.foreign ? { nationality: cfg.foreign!.countryId } : {}),
  };
}

const holds = (s: HotelStep) => s === "autoHold" || s === "holdConfirm" || s === "holdCancel";

/** Goes through hotels until one offers a room this case can be run on. */
async function findRoom(c: HotelCase, cfg: CertifyConfig): Promise<{ q: HotelSearch; review: HotelReview }> {
  const cities = c.intl ? (cfg.intlCities ?? ["DXB", "SIN", "BKK"]) : (cfg.domesticCities ?? ["DEL", "BOM", "GOA"]);
  let reviews = 0;
  let lastError: unknown;
  for (const city of cities) {
    const q = hotelSearch(c, cfg, city);
    let list;
    try {
      list = await tripjackHotels.search(q);
    } catch (e) {
      lastError = e;
      continue;
    }
    for (const h of list.slice(0, certifyPace.hotelsPerCity)) {
      if (reviews >= certifyPace.reviewsPerCase) break;
      await sleep(certifyPace.gap);
      try {
        const d = await tripjackHotels.detail(h.id, q);
        const rooms = (d?.rooms ?? []).filter((r) => (c.step === "cancelLate" ? !r.freeCancelUntil : c.step === "cancelFree" || holds(c.step) || c.step === "policy" ? !!r.freeCancelUntil : true));
        for (const room of rooms.slice(0, 2)) {
          reviews++;
          const review = await tripjackHotels.review(h.id, room.id, q);
          if (holds(c.step) && !review.holdAllowed) continue;
          if (review.panRequired && !(cfg.pan || (c.pan === "corporate" && cfg.corporatePan))) continue;
          if (review.passportRequired && !c.foreign && !cfg.passport?.number) continue;
          return { q, review };
        }
      } catch (e) {
        lastError = e;
      }
    }
  }
  throw new Error(`No room found that fits this case (${reviews} tried)${lastError ? `; last answer: ${(lastError as Error).message}` : ""}`);
}

function hotelRequest(c: HotelCase, cfg: CertifyConfig, q: HotelSearch, review: HotelReview): BookRequest {
  const types = q.rooms.flatMap((r): BookTraveller["type"][] => [...Array<"ADULT">(r.adults).fill("ADULT"), ...Array<"CHILD">(r.children).fill("CHILD")]);
  let travellers = guests(types, q.checkIn);
  const pan = c.pan === "corporate" ? cfg.corporatePan : c.pan || review.panRequired ? cfg.pan : undefined;
  if (pan) travellers = travellers.map((t) => (t.type === "ADULT" ? { ...t, pan } : t));
  const passport = c.foreign
    ? { passportNo: cfg.foreign!.passportNumber, passportExpiry: cfg.foreign!.passportExpiry }
    : review.passportRequired
      ? { passportNo: cfg.passport!.number, passportExpiry: cfg.passport!.expiry }
      : null;
  if (passport) travellers = travellers.map((t) => ({ ...t, ...passport }));
  return {
    supplierRef: review.supplierRef,
    amount: review.total,
    travellers,
    contact: { ...cfg.contact, name: `${travellers[0].firstName} ${travellers[0].lastName}` },
    extra: { rooms: q.rooms.length, occupancy: q.rooms },
  };
}

/** TripJack's own id for a country, from its nationality list, when the settings give a code like GB. */
async function countryId(value: string): Promise<string> {
  if (!/^[a-z]{2}$/i.test(value)) return value;
  const res = await fetch(`${tripjackBase()}/hms/v3/nationality-info`, { headers: { apikey: tripjackKey() }, signal: AbortSignal.timeout(45000), cache: "no-store", redirect: "error" });
  const list = ((await res.json().catch(() => ({}))) as { nationalityInfos?: { code?: string; countryId?: string }[] }).nationalityInfos ?? [];
  const id = list.find((n) => n.code?.toUpperCase() === value.toUpperCase())?.countryId;
  if (!id) throw new Error(`TripJack's nationality list gave no id for ${value.toUpperCase()} (HTTP ${res.status})`);
  return String(id);
}

/** TripJack says to read a booking every 5 s, for up to 180 s, until it settles. */
async function settled(status: (ref: string) => Promise<BookResult>, ref: string, res: BookResult): Promise<BookResult> {
  for (let i = 0; i < certifyPace.polls && res.status === "PENDING"; i++) {
    await sleep(certifyPace.poll);
    res = await status(ref).catch(() => res);
  }
  return res;
}

/** Sends the cancellation, and once more after a wait if TripJack's server gave no answer and the booking still stands. */
async function cancelHotel(ref: string) {
  try {
    return await tripjackHotels.cancel!(ref);
  } catch (e) {
    if (!isUncertain(e)) throw e;
    await sleep(certifyPace.cancelWait);
    const now = await tripjackHotels.cancelStatus!(ref).catch(() => null);
    if (now?.state === "DONE") return { ok: true, message: CANCEL_UNANSWERED };
    return tripjackHotels.cancel!(ref);
  }
}

async function runHotelCase(c: HotelCase, cfg: CertifyConfig, made: (b: MadeBooking) => void): Promise<CaseResult> {
  if (c.pan === "same" && !cfg.pan) throw new Skip("needs a PAN in the settings file");
  if (c.pan === "corporate" && !cfg.corporatePan) throw new Skip("needs a company PAN in the settings file");
  if (c.foreign && !(cfg.foreign?.countryId && cfg.foreign.passportNumber)) throw new Skip("needs the non-Indian guest's country id and passport in the settings file");
  if (c.foreign) cfg = { ...cfg, foreign: { ...cfg.foreign!, countryId: await countryId(cfg.foreign!.countryId) } };
  const { q, review } = await findRoom(c, cfg);
  const ref = review.supplierRef;
  if (c.step === "policy") return { outcome: "DONE", note: "also send a screenshot of this policy on the site's checkout page" };
  const request = hotelRequest(c, cfg, q, review);
  made({ product: "HOTEL", case: String(c.no), bookingId: ref, amount: request.amount, ...(c.step === "autoHold" ? { leave: true } : {}) });
  const done = (note?: string): CaseResult => ({ outcome: "DONE", bookingId: ref, note });
  const failed = (note?: string): CaseResult => ({ outcome: "FAILED", bookingId: ref, note });

  if (holds(c.step)) {
    const held = await tripjackHotels.hold!(request);
    if (!held.ok) return failed(held.message);
    if (c.step === "autoHold") return done(`held until ${review.holdUntil}; run "check" after that`);
    if (c.step === "holdConfirm") {
      const booked = await settled(tripjackHotels.status!, ref, await tripjackHotels.book({ ...request, extra: { ...request.extra, held: true } }));
      return booked.status === "CONFIRMED" ? done() : failed(booked.staffNote ?? booked.message ?? booked.status);
    }
  } else {
    const booked = await settled(tripjackHotels.status!, ref, await tripjackHotels.book(request));
    if (booked.status === "FAILED") return failed(booked.message);
    if (c.step === "instant") return done(booked.status === "CONFIRMED" ? undefined : "still in progress at TripJack");
  }
  const cancelled = await cancelHotel(ref);
  // TripJack wants its own answer to the cancellation in the logs.
  if (cancelled.message === CANCEL_UNANSWERED) return failed("cancelled, but TripJack's answer to the cancellation didn't arrive, so the log is incomplete");
  return done(cancelled.pending ? "cancellation still in progress at TripJack" : undefined);
}

/* ---------------- running ---------------- */

export interface RunOptions {
  out: string;
  config: CertifyConfig;
  log?: (line: string) => void;
}

async function runCase(opts: RunOptions, product: "flights" | "hotels", no: string, folder: string, work: (made: (b: MadeBooking) => void) => Promise<CaseResult>) {
  const calls: WireCall[] = [];
  const results = readResults(opts.out);
  const made = (b: MadeBooking) => {
    results.bookings.push(b);
    save(opts.out, results);
  };
  let result: CaseResult;
  try {
    result = await recordTripjack((c) => calls.push(c), () => work(made));
  } catch (e) {
    result = { outcome: e instanceof Skip ? "SKIPPED" : "FAILED", note: (e as Error).message.slice(0, 300) };
  }
  const dir = join(opts.out, folder);
  const failedDir = join(opts.out, "failed", folder);
  rmSync(failedDir, { recursive: true, force: true });
  if (result.outcome === "DONE") {
    rmSync(dir, { recursive: true, force: true });
    (product === "flights" ? writeFlightLogs : writeHotelLogs)(dir, calls);
    const cancelled = calls.some((c) => c.path.includes("cancel-booking/"));
    for (const b of results.bookings) if (b.bookingId === result.bookingId && cancelled) b.cancelled = true;
  } else if (calls.length) writeAll(failedDir, calls);
  results[product][no] = result;
  save(opts.out, results);
  opts.log?.(`${product === "flights" ? "Flight" : "Hotel"} case ${no}: ${result.outcome}${result.bookingId ? ` ${result.bookingId}` : ""}${result.note ? ` (${result.note})` : ""}`);
}

export async function runFlights(opts: RunOptions, only?: string) {
  await runFlightCases(opts, FLIGHT_CASES.filter((x) => !only || x.no === only || x.no.replace(/[ab]$/, "") === only));
}

export async function runHotels(opts: RunOptions, only?: string) {
  await runHotelCases(opts, HOTEL_CASES.filter((x) => !only || String(x.no) === only));
}

/** Only the cases that didn't go through last time (failed, skipped, never run) or were left in progress. */
export async function rerun(opts: RunOptions) {
  const last = readResults(opts.out);
  const again = (x?: CaseResult) => x?.outcome !== "DONE" || /in progress/i.test(x.note ?? "");
  await runFlightCases(opts, FLIGHT_CASES.filter((c) => again(last.flights[c.no])));
  await runHotelCases(opts, HOTEL_CASES.filter((c) => again(last.hotels[String(c.no)])));
}

async function runFlightCases(opts: RunOptions, cases: FlightCase[]) {
  for (const c of cases) await runCase(opts, "flights", c.no, flightFolder(c), (made) => runFlightCase(c, opts.config, made));
}

async function runHotelCases(opts: RunOptions, cases: HotelCase[]) {
  if (!cases.length) return;
  // TripJack's city list is read in full first, so no case gives up while it is still loading.
  await warmHotelStatic([...(opts.config.domesticCities ?? ["DEL", "BOM", "GOA"]), ...(opts.config.intlCities ?? ["DXB", "SIN", "BKK"])]);
  for (const c of cases) await runCase(opts, "hotels", String(c.no), hotelFolder(c.no), (made) => runHotelCase(c, opts.config, made));
}

/** After the hold's deadline: reads case 1 back, to show TripJack cancelled it. */
export async function checkHold(opts: RunOptions) {
  const results = readResults(opts.out);
  const held = [...results.bookings].reverse().find((b) => b.product === "HOTEL" && b.leave);
  if (!held) throw new Error("Hotel case 1 hasn't been run yet");
  const calls: WireCall[] = [];
  const res = await recordTripjack((c) => calls.push(c), () => tripjackHotels.status!(held.bookingId));
  const after = lastOf(calls, "/oms/v3/hotel/booking-details");
  if (after) write(join(opts.out, hotelFolder(1)), "TJ test hotel detail after cancel Response", after.response);
  const cancelled = res.status === "FAILED";
  results.hotels["1"] = { outcome: "DONE", bookingId: held.bookingId, note: cancelled ? "TripJack cancelled the hold" : "not cancelled yet; run \"check\" again later" };
  save(opts.out, results);
  opts.log?.(`Hotel case 1: ${results.hotels["1"].note}`);
}

/** Hotel case 14, and the flight bookings with it: cancels every test booking this run made. */
export async function cancelAll(opts: RunOptions) {
  const results = readResults(opts.out);
  for (const b of results.bookings.filter((x) => !x.cancelled && !x.leave)) {
    const calls: WireCall[] = [];
    const name = `${b.product === "HOTEL" ? "Hotel" : "Flight"} case ${b.case} ${b.bookingId}`;
    let note = "cancelled";
    let gone = false;
    try {
      await recordTripjack(
        (c) => calls.push(c),
        async () => {
          if (b.product === "HOTEL") {
            await tripjackHotels.status!(b.bookingId);
            await cancelHotel(b.bookingId);
          } else gone = !(await cancelFlight(b));
        },
      );
      b.cancelled = true;
    } catch (e) {
      const why = reason(e);
      // A booking TripJack turned down was never made.
      if (/no order found/i.test(why)) {
        b.cancelled = true;
        save(opts.out, results);
        opts.log?.(`${name}: nothing to cancel, TripJack never made this booking`);
        continue;
      }
      const code = (e as SupplierError).code;
      note = `couldn't cancel: ${why}${CANCEL_HINTS[code] ? ` (${CANCEL_HINTS[code]})` : ""}`;
    }
    if (gone) {
      save(opts.out, results);
      opts.log?.(`${name}: nothing to cancel, TripJack shows it as failed or already cancelled`);
      continue;
    }
    const folder = b.product === "HOTEL" ? join(hotelFolder(14), `case ${b.case} ${b.bookingId}`) : join("flights", "cancellation", `case-${b.case} ${b.bookingId}`);
    const dir = join(opts.out, note === "cancelled" ? folder : join("failed", folder));
    rmSync(join(opts.out, "failed", folder), { recursive: true, force: true });
    if (note !== "cancelled") writeAll(dir, calls);
    else (b.product === "HOTEL" ? writeHotelLogs : writeFlightLogs)(dir, calls);
    save(opts.out, results);
    opts.log?.(`${name}: ${note}`);
  }
}

/** False when there was nothing left to cancel. */
async function cancelFlight(b: MadeBooking): Promise<boolean> {
  // TripJack only cancels a ticketed booking, so its status goes in the log first.
  const now = await tripjackFlights.status!(b.bookingId);
  if (now.status === "FAILED") return false;
  // Asking the charges first is optional at TripJack: a refusal there doesn't stop the cancellation.
  await tripjackFlights.cancelQuote!(b.bookingId, { paid: b.amount, itinerary: { search: { pax: b.pax } } }).catch(() => null);
  const res = await tripjackFlights.cancel!(b.bookingId);
  await sleep(certifyPace.gap * 4);
  await tripjackFlights.cancelStatus!(b.bookingId, res.amendmentId);
  return true;
}

/** TripJack's message and, where it gives one, the detail behind it (often the airline's own reason). */
function reason(e: unknown) {
  const { message, details } = e as SupplierError;
  const more = Array.isArray(details) ? (details[0] as { details?: unknown } | undefined)?.details : undefined;
  return [message, typeof more === "string" && more !== message ? more : ""].filter(Boolean).join(": ").slice(0, 300);
}

/** By TripJack's error code. */
const CANCEL_HINTS: Record<string, string> = {
  "2518": 'not ticketed yet; run "cancel" again later',
  "2540": "TripJack's support has to cancel this one",
  "2563": "TripJack's supplier won't cancel it online",
};

export const results = readResults;
