// The TripJack certification run (src/lib/providers/tripjack/certify.ts) against a made-up TripJack:
// every case books through the same provider code as the website and leaves its logs in a folder.
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { assertTestServers, cancelAll, certifyPace, checkConfig, checkHold, FLIGHT_CASES, flightPicks, HOTEL_CASES, rerun, results, runFlights, runHotels, type CertifyConfig } from "@/lib/providers/tripjack/certify";
import { tripjackFlights } from "@/lib/providers/tripjack/flights";
import { pace } from "@/lib/providers/tripjack/hotels";
import { tj } from "@/lib/providers/tripjack/client";
import { recordTripjack, type WireCall } from "@/lib/providers/tripjack/record";
import { returnPairOk, type FlightOption, type FlightSearchResult } from "@/lib/providers/types";

const KEY = "certify-secret-key-123";
type Body = Record<string, unknown> & { [k: string]: unknown };
const reply = (data: unknown) => new Response(JSON.stringify(data), { status: 200, headers: { "content-type": "application/json" } });
const ok = { status: { success: true, httpStatus: 200 } };

/** What the made-up TripJack does wrong, for the tests that ask for it. */
const trouble = { reviewsToRefuse: 0, slowBookings: 0, cancelTimesOut: false, noOrder: false, cancelGatewayErrors: 0, noCharges: false, noFlightCancel: false };

/* ---- flights ---- */
const INDIAN = new Set(["DEL", "BOM", "BLR", "MAA"]);
let seq = 0;
const trips = new Map<string, { sI: unknown[] }>();
const seg = (from: string, to: string, date: string, time: string, extra: object = {}) => ({
  id: `${++seq}`,
  fD: { aI: { code: "AI", name: "Air India" }, fN: String(100 + seq) },
  da: { code: from },
  aa: { code: to },
  dt: `${date}T${time}`,
  at: `${date}T${String(Number(time.slice(0, 2)) + 2).padStart(2, "0")}:00`,
  duration: 120,
  ssrInfo: { BAGGAGE: [{ code: "XB15", amount: 500, desc: "15 kg extra" }], MEAL: [{ code: "VGML", amount: 200, desc: "Veg meal" }] },
  ...extra,
});
type Leg = { fromCityOrAirport: { code: string }; toCityOrAirport: { code: string }; travelDate: string };
const segsFor = (l: Leg, connecting: boolean, time: string, extra: object = {}) =>
  connecting
    ? [seg(l.fromCityOrAirport.code, "HYD", l.travelDate, time, extra), seg("HYD", l.toCityOrAirport.code, l.travelDate, "14:00", extra)]
    : [seg(l.fromCityOrAirport.code, l.toCityOrAirport.code, l.travelDate, time, extra)];
function trip(sI: unknown[], special?: { sri: string; msri: string[] }) {
  const price = (id: string, identifier: string, TF: number, more: object = {}) => {
    const fd = { fC: { TF, BF: TF - 500, TAF: 500 }, rT: 1, cc: "ECONOMY" };
    trips.set(id, { sI });
    return { id, fareIdentifier: identifier, ...more, fd: { ADULT: fd, CHILD: fd, INFANT: fd } };
  };
  return { sI, totalPriceList: [price(`p${++seq}`, "PUBLISHED", 5000), ...(special ? [price(`p${++seq}`, "SPECIAL_RETURN", 4000, special)] : [])] };
}
function search(routes: Leg[]) {
  const domestic = routes.every((l) => INDIAN.has(l.fromCityOrAirport.code) && INDIAN.has(l.toCityOrAirport.code));
  const both = (l: Leg, time: string, special?: { sri: string; msri: string[] }) => [trip(segsFor(l, false, time), special), trip(segsFor(l, true, time))];
  if (routes.length === 1) return { ONWARD: both(routes[0], "06:00") };
  const isReturn = routes.length === 2 && routes[0].fromCityOrAirport.code === routes[1].toCityOrAirport.code;
  if (domestic && isReturn) return { ONWARD: both(routes[0], "06:00", { sri: "OUT1", msri: ["BACK1"] }), RETURN: both(routes[1], "07:00", { sri: "BACK1", msri: ["OUT1"] }) };
  if (domestic) return Object.fromEntries(routes.map((l, i) => [String(i), both(l, "06:00")]));
  // International: one fare for the whole trip, every mix of direct and connecting.
  const mixes = routes.reduce<boolean[][]>((a) => a.flatMap((m) => [[...m, false], [...m, true]]), [[]]);
  return { COMBO: mixes.map((m) => trip(routes.flatMap((l, i) => segsFor(l, m[i], "06:00", isReturn && i === 1 ? { isRs: true } : {})))) };
}

/* ---- hotels ---- */
const bookings = new Map<string, string>();
const future = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 19);
const roomOption = (id: string, refundable: boolean) => ({
  optionId: id,
  mealBasis: "ROOM_ONLY",
  roomInfo: [{ id: "r1", name: "Deluxe Room" }],
  pricing: { totalPrice: refundable ? 9000 : 7000, currency: "INR" },
  inventory: { available: true },
  cancellation: refundable ? { isRefundable: true, deadlineDateTime: future(20), penalties: [{ from: future(-1), to: future(20), amount: 0 }] } : { isRefundable: false, penalties: [] },
});

function fakeTripJack(url: string, init: RequestInit): Response {
  const path = new URL(url).pathname;
  const body = (init.body ? JSON.parse(String(init.body)) : {}) as Body;
  const id = String(body.bookingId ?? "");
  if (trouble.noOrder && path.startsWith("/oms/v1/air/amendment/")) return reply({ status: { success: false, httpStatus: 400 }, errors: [{ errCode: "1", message: "No order found with given orderId" }] });
  switch (path) {
    case "/hms/v3/nationality-info":
      return reply({ ...ok, nationalityInfos: [{ countryName: "United Kingdom", code: "GB", countryId: "232" }] });
    case "/fms/v1/air-search-all":
      return reply({ ...ok, searchResult: { tripInfos: search((body.searchQuery as { routeInfos: Leg[] }).routeInfos) } });
    case "/fms/v1/review": {
      if (trouble.reviewsToRefuse-- > 0) return reply({ status: { success: false, httpStatus: 400 }, errors: [{ errCode: "1000", message: "Requested flight is no longer available" }] });
      const ids = body.priceIds as string[];
      return reply({ ...ok, bookingId: `TJS10${++seq}`, tripInfos: ids.map((p) => trip(trips.get(p)!.sI as unknown[])), totalPriceInfo: { totalFareDetail: { fC: { TF: 12000, BF: 10000, TAF: 2000 } } }, conditions: { st: 900, isa: true } });
    }
    case "/fms/v1/seat":
      return reply({ ...ok, tripSeatMap: { tripSeat: {} } });
    case "/oms/v1/air/book":
      bookings.set(id, "SUCCESS");
      return reply({ ...ok, bookingId: id });
    case "/oms/v1/booking-details":
      return reply({ ...ok, order: { status: bookings.get(id) }, itemInfos: { AIR: { travellerInfos: [{ pnrDetails: { "DEL-BOM": "ABC123" } }] } }, echoed: KEY });
    case "/oms/v1/air/amendment/amendment-charges":
      if (trouble.noCharges) return reply({ status: { success: false, httpStatus: 400 }, errors: [{ errCode: "2540", message: "Please contact support team to know the amendment charges" }] });
      return reply({ ...ok, trips: [] });
    case "/oms/v1/air/amendment/submit-amendment":
      if (trouble.noFlightCancel) return reply({ status: { success: false, httpStatus: 400 }, errors: [{ errCode: "2563", message: "Unable to raise amendment. Please try again after sometime", details: "Supplier rejected auto cancellation" }] });
      return reply({ ...ok, amendmentId: "AMD1" });
    case "/oms/v1/air/amendment/amendment-details":
      return reply({ ...ok, amendmentStatus: "SUCCESS" });
    case "/hms/v3/content/fetch-hotel-mapping":
      return reply({ ...ok, hotels: [{ tjHotelId: "5001" }] });
    case "/hms/v3/hotel/listing":
      return reply({ ...ok, correlationId: "c1", hotels: [{ hotelId: "5001", name: "Sea Breeze", options: [roomOption("o-free", true), roomOption("o-fixed", false)] }] });
    case "/hms/v3/content/fetch-hotel-content":
      return reply({ ...ok, hotels: [{ tjHotelId: "5001", name: "Sea Breeze" }] });
    case "/hms/v3/hotel/pricing":
      return reply({ ...ok, correlationId: "c1", reviewHash: "hash", options: [roomOption("p-free", true), roomOption("p-fixed", false)] });
    case "/hms/v3/hotel/review":
      return reply({ ...ok, bookingId: `TJH20${++seq}`, onholdAllowed: true, option: roomOption(String(body.optionId), body.optionId === "p-free") });
    case "/oms/v3/hotel/book":
      bookings.set(id, body.paymentInfos ? "SUCCESS" : "ON_HOLD");
      return reply({ ...ok, bookingId: id });
    case "/oms/v3/hotel/confirm-book":
      bookings.set(id, "SUCCESS");
      return reply({ ...ok, bookingId: id });
    case "/oms/v3/hotel/booking-details":
      return reply({ ...ok, order: { bookingId: id, status: trouble.slowBookings-- > 0 ? "IN_PROGRESS" : bookings.get(id) } });
    default:
      if (path.startsWith("/oms/v3/hotel/cancel-booking/")) {
        if (trouble.cancelGatewayErrors-- > 0) return new Response("<html>Gateway Time-out</html>", { status: 504 });
        bookings.set(path.split("/").pop()!, "CANCELLED");
        if (trouble.cancelTimesOut) throw Object.assign(new Error("aborted"), { name: "AbortError" });
        return reply(ok);
      }
      throw new Error(`unexpected call ${path}`);
  }
}

const config: CertifyConfig = {
  contact: { email: "desk@example.com", phone: "9000000000" },
  pan: "ABCDE1234F",
  corporatePan: "ABCCE1234F",
  passport: { number: "Z0000000", expiry: "2035-01-01" },
  foreign: { countryId: "231", passportNumber: "X0000000", passportExpiry: "2035-01-01" },
  gst: { number: "29ABCDE1234F1Z5", name: "Example Co", email: "desk@example.com", phone: "9000000000", address: "1 Example Road" },
};

const out = mkdtempSync(join(tmpdir(), "certify-"));
const read = (...p: string[]) => JSON.parse(readFileSync(join(out, ...p), "utf8"));
const folders = (...p: string[]) => readdirSync(join(out, ...p));
const allFiles = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? allFiles(join(dir, n)) : [join(dir, n)]));

beforeAll(() => {
  vi.stubEnv("TRIPJACK_API_KEY", KEY);
  vi.stubEnv("TRIPJACK_HOTEL_REGION_IDS", JSON.stringify({ DEL: ["1"], BOM: ["2"], GOA: ["3"], DXB: ["4"], SIN: ["5"], BKK: ["6"] }));
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => fakeTripJack(url, init));
  certifyPace.gap = 0;
  certifyPace.poll = 0;
  certifyPace.cancelWait = 0;
  pace.gap = 0;
  pace.holdGap = 0;
});
afterAll(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  rmSync(out, { recursive: true, force: true });
});

describe("TripJack certification run", () => {
  it("only runs against TripJack's test servers", () => {
    expect(() => assertTestServers()).not.toThrow();
    for (const [name, url] of [["TRIPJACK_BASE_URL", "https://api.tripjack.com"], ["TRIPJACK_HOTEL_BOOKER_URL", "https://hotel-booker.tripjack.com"], ["TRIPJACK_HOTEL_BASE_URL", "https://apitest.tripjack.com.example.com"]]) {
      vi.stubEnv(name, url);
      expect(() => assertTestServers()).toThrow(/test server/);
      vi.stubEnv(name, "");
    }
  });

  it("checks the settings file", () => {
    expect(checkConfig(config)).toEqual([]);
    expect(checkConfig({ contact: { email: "", phone: "1" }, pan: "nope" })).toHaveLength(3);
  });

  it("keeps nothing unless asked, and never the API key", async () => {
    const calls: WireCall[] = [];
    await tj("/oms/v1/booking-details", { bookingId: "none" });
    await recordTripjack((c) => calls.push(c), () => tj("/oms/v1/booking-details", { bookingId: "none" }));
    expect(calls).toHaveLength(1);
    expect(calls[0].response).toContain("REDACTED");
    expect(JSON.stringify(calls)).not.toContain(KEY);
  });

  it("pairs a Special Return only with its partner", () => {
    const a = { sri: "OUT1", msri: ["BACK1"] };
    const b = { sri: "BACK1", msri: ["OUT1"] };
    expect(returnPairOk(a, b)).toBe(true);
    expect(returnPairOk(undefined, undefined)).toBe(true);
    expect(returnPairOk(a, undefined)).toBe(false);
    expect(returnPairOk(a, { sri: "BACK2", msri: ["OUT2"] })).toBe(false);
  });

  it("books every flight case and writes its logs", async () => {
    await runFlights({ out, config });
    const r = results(out);
    expect(Object.entries(r.flights).filter(([, x]) => x.outcome !== "DONE")).toEqual([]);
    expect(Object.keys(r.flights)).toHaveLength(FLIGHT_CASES.length);
    const gst = folders("flights", "oneway").find((f) => f.startsWith("case-2-"))!;
    expect(gst).toBe("case-2-DEL-BOM-1A-CONNECTING");
    for (const name of ["Search", "Review", "Seat", "Booking", "BookingDetail"]) {
      expect(existsSync(join(out, "flights", "oneway", gst, `${name}Request.json`))).toBe(true);
      expect(existsSync(join(out, "flights", "oneway", gst, `${name}Response.json`))).toBe(true);
    }
    expect(read("flights", "oneway", gst, "BookingRequest.json").gstInfo.gstNumber).toBe(config.gst!.number);
    const intl = read("flights", "roundtrip", "case-10-DEL-DXB-2A-2C-DIRECT", "BookingRequest.json");
    expect(intl.travellerInfo).toHaveLength(4);
    expect(intl.travellerInfo[0]).toMatchObject({ pNum: "Z0000000", pNat: "IN" });
    expect(intl.travellerInfo[0].ssrBaggageInfos).toHaveLength(2);
    // 12000 for the fare, and a bag and a meal each way for four people.
    expect(intl.paymentInfos[0].amount).toBe(12000 + 4 * 2 * 700);
    const special = read("flights", "roundtrip", "case-8-DEL-BOM-3A-2C-DIRECT", "ReviewRequest.json");
    expect(special.priceIds).toHaveLength(2);
    expect(r.flights["8"].note).toBeUndefined();
  });

  it("runs every hotel case and writes its logs", async () => {
    await runHotels({ out, config });
    const r = results(out);
    expect(Object.entries(r.hotels).filter(([, x]) => x.outcome !== "DONE")).toEqual([]);
    expect(Object.keys(r.hotels)).toHaveLength(HOTEL_CASES.length);
    const files = (n: number) => folders("hotels", `Test Case ${n}`);
    expect(files(1)).toContain("TJ test Hotel Hold Request.json");
    expect(files(1)).not.toContain("TJ test Hotel Book Request.json");
    expect(files(3)).toEqual(expect.arrayContaining(["TJ test Hotel Hold Request.json", "TJ test Hotel Confirm Hold Booking Request.json", "TJ test hotel booking detail Response.json"]));
    expect(files(4)).toEqual(expect.arrayContaining(["TJ test Hotel Book Request.json", "TJ Test Hotel Cancel Request.json", "TJ test hotel detail after cancel Response.json"]));
    expect(files(6)).not.toContain("TJ test Hotel Confirm Hold Booking Request.json");
    expect(files(9)).toContain("TJ test Hotel cancellation policy Response.json");
    const five = read("hotels", "Test Case 4", "TJ test Hotel Book Request.json");
    expect(five.roomTravellerInfo.map((x: { travellerInfo: unknown[] }) => x.travellerInfo.length)).toEqual([3, 3, 2, 1, 1]);
    const pans = (n: number) => read("hotels", `Test Case ${n}`, "TJ test Hotel Book Request.json").roomTravellerInfo.flatMap((x: { travellerInfo: { pt: string; pan?: string }[] }) => x.travellerInfo.filter((t) => t.pt === "ADULT").map((t) => t.pan));
    expect(new Set(pans(10))).toEqual(new Set([config.pan]));
    expect(new Set(pans(13))).toEqual(new Set([config.corporatePan]));
    expect(new Set(pans(2))).toEqual(new Set([undefined]));
    expect(read("hotels", "Test Case 12", "TJ test Hotel Search Request.json").nationality).toBe("231");
  });

  it("shows the held room cancelled, and cancels the rest", async () => {
    const held = results(out).bookings.find((b) => b.leave)!;
    bookings.set(held.bookingId, "CANCELLED");
    await checkHold({ out, config });
    expect(results(out).hotels["1"].note).toBe("TripJack cancelled the hold");
    await cancelAll({ out, config });
    expect(results(out).bookings.filter((b) => !b.cancelled && !b.leave)).toEqual([]);
    expect(folders("hotels", "Test Case 14").length).toBeGreaterThan(0);
    expect(folders("flights", "cancellation").length).toBe(FLIGHT_CASES.length);
    for (const f of allFiles(out)) expect(readFileSync(f, "utf8")).not.toContain(KEY);
    // The summary is what gets read out: no guest details in it.
    expect(readFileSync(join(out, "README.md"), "utf8")).not.toMatch(/ABCDE1234F|Z0000000|desk@/);
  });

  it("calls a girl Ms on flights, which is the only title TripJack takes", () => {
    const sent = read("flights", "roundtrip", "case-8-DEL-BOM-3A-2C-DIRECT", "BookingRequest.json").travellerInfo as { ti: string; pt: string }[];
    const children = sent.filter((t) => t.pt === "CHILD").map((t) => t.ti);
    expect(children).toEqual(expect.arrayContaining(["Ms", "Master"]));
    expect(sent.map((t) => t.ti)).not.toContain("Miss");
  });

  it("gets past what went wrong on TripJack's test server", async () => {
    const dir = mkdtempSync(join(tmpdir(), "certify-trouble-"));
    const opts = { out: dir, config: { ...config, foreign: { ...config.foreign!, countryId: "gb" } } };
    // Every fare on the first dates has gone.
    trouble.reviewsToRefuse = 2;
    await runFlights(opts, "1");
    expect(results(dir).flights["1"].outcome).toBe("DONE");
    // A booking that is still in progress at first is read again until it settles.
    trouble.slowBookings = 3;
    await runHotels(opts, "2");
    expect(results(dir).hotels["2"]).toMatchObject({ outcome: "DONE" });
    expect(results(dir).hotels["2"].note).toBeUndefined();
    // The cancellation goes through but its answer is lost: the log is incomplete, so the case is to be run again.
    trouble.cancelTimesOut = true;
    await runHotels(opts, "4");
    trouble.cancelTimesOut = false;
    expect(results(dir).hotels["4"]).toMatchObject({ outcome: "FAILED" });
    expect(results(dir).hotels["4"].note).toMatch(/cancelled, but/);
    await runHotels(opts, "12");
    expect(JSON.parse(readFileSync(join(dir, "hotels", "Test Case 12", "TJ test Hotel Search Request.json"), "utf8")).nationality).toBe("232");
    // A booking TripJack never made has nothing to cancel.
    trouble.noOrder = true;
    const said: string[] = [];
    await cancelAll({ ...opts, log: (l) => said.push(l) });
    trouble.noOrder = false;
    expect(said.find((l) => l.startsWith("Flight case 1 "))).toContain("nothing to cancel");
    expect(results(dir).bookings.filter((b) => !b.cancelled)).toEqual([]);
    rmSync(dir, { recursive: true, force: true });
  });

  it("tries other airlines, other fares and fares with enough seats", () => {
    const option = (airline: string, ...fares: [string, number, number?][]) =>
      ({ segments: [{ id: "s1", airline }, { id: "s2", airline }], fares: fares.map(([id, total, seatsLeft]) => ({ id, total, seatsLeft })) }) as unknown as FlightOption;
    const res = {
      onward: [option("6E", ["a1", 100], ["a2", 200]), option("6E", ["b1", 110]), option("AI", ["c1", 120, 1], ["c2", 220, 9]), option("UK", ["d1", 130, 1])],
      return: [],
    } as unknown as FlightSearchResult;
    const picks = (pax: [number, number, number]) => flightPicks({ ...FLIGHT_CASES.find((c) => c.no === "2")!, pax }, res).map((p) => p.priceIds[0]);
    expect(picks([1, 0, 0])).toEqual(["a1", "c1", "d1", "b1", "a2", "c2"]);
    expect(picks([2, 2, 0])).toEqual(["a1", "c2", "b1", "a2"]);
  });

  it("waits for a ticket, and gets past a dropped cancellation and refused charges", async () => {
    const dir = mkdtempSync(join(tmpdir(), "certify-cancel-"));
    const opts = { out: dir, config };
    const log = (said: string[]) => ({ ...opts, log: (l: string) => said.push(l) });
    // TripJack's server drops the first cancellation: it is sent again, and the logs show the answered one.
    trouble.cancelGatewayErrors = 1;
    await runHotels(opts, "4");
    expect(results(dir).hotels["4"]).toMatchObject({ outcome: "DONE" });
    expect(JSON.parse(readFileSync(join(dir, "hotels", "Test Case 4", "TJ Test Hotel Cancel Response.json"), "utf8")).status.success).toBe(true);
    // A ticket that isn't issued at first is read again until it is.
    const book = vi.spyOn(tripjackFlights, "book").mockImplementationOnce(async (r) => {
      bookings.set(r.supplierRef, "SUCCESS");
      return { ok: true, supplierRef: r.supplierRef, status: "PENDING", message: "Ticketing in progress" };
    });
    await runFlights(opts, "1");
    book.mockRestore();
    expect(results(dir).flights["1"]).toMatchObject({ outcome: "DONE" });
    expect(results(dir).flights["1"].note).toBeUndefined();
    // TripJack refuses the cancellation: its code and reason are reported.
    const said: string[] = [];
    trouble.noFlightCancel = true;
    await cancelAll(log(said));
    trouble.noFlightCancel = false;
    expect(said.find((l) => l.startsWith("Flight case 1 "))).toContain("Supplier rejected auto cancellation (TripJack's supplier won't cancel it online)");
    // Refused charges don't stop the cancellation itself.
    trouble.noCharges = true;
    await cancelAll(log(said));
    trouble.noCharges = false;
    expect(results(dir).bookings.filter((b) => !b.cancelled)).toEqual([]);
    expect(existsSync(join(dir, "failed", "flights", "cancellation", `case-1 ${results(dir).flights["1"].bookingId}`))).toBe(false);
    rmSync(dir, { recursive: true, force: true });
  });

  it("reruns only what didn't go through", async () => {
    const dir = mkdtempSync(join(tmpdir(), "certify-rerun-"));
    await runHotels({ out: dir, config: { contact: config.contact } }, "13");
    await runHotels({ out: dir, config }, "2");
    const first = results(dir).hotels["2"].bookingId;
    await rerun({ out: dir, config });
    const r = results(dir);
    expect(r.hotels["2"].bookingId).toBe(first);
    expect(r.hotels["13"].outcome).toBe("DONE");
    expect(Object.keys(r.flights)).toHaveLength(FLIGHT_CASES.length);
    rmSync(dir, { recursive: true, force: true });
  });

  it("skips the cases whose details weren't filled in", async () => {
    const other = mkdtempSync(join(tmpdir(), "certify-skip-"));
    await runHotels({ out: other, config: { contact: config.contact } }, "13");
    await runFlights({ out: other, config: { contact: config.contact } }, "3");
    expect(results(other).hotels["13"]).toMatchObject({ outcome: "SKIPPED" });
    expect(results(other).flights["3"]).toMatchObject({ outcome: "SKIPPED" });
    expect(results(other).bookings).toEqual([]);
    rmSync(other, { recursive: true, force: true });
  });
});
