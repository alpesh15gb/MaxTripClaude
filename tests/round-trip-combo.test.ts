import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mostStops, toView } from "@/components/flights/model";
import { addDays, toDay } from "@/lib/format";
import { isReturnSeg, type FlightSearch } from "@/lib/providers/types";

// International round trips come from TripJack as COMBO: both ways in one trip, with one price id.
const out = toDay(addDays(new Date(), 20));
const home = toDay(addDays(new Date(), 25));
const q: FlightSearch = { from: "DEL", to: "DXB", date: out, returnDate: home, pax: { adults: 1, children: 0, infants: 0 }, cabin: "ECONOMY" };
const seg = (id: string, from: string, to: string, day: string, h: string, more = {}) => ({ id, fD: { aI: { code: "EK", name: "Emirates" }, fN: id }, da: { code: from }, aa: { code: to }, dt: `${day}T${h}:00`, at: `${day}T${h}:50`, duration: 200, ...more });
const trip = (id: string, sI: ReturnType<typeof seg>[]) => ({ sI, totalPriceList: [{ id, fareIdentifier: "PUBLISHED", fd: { ADULT: { fC: { BF: 20000, TAF: 5000, TF: 25000 }, cc: "ECONOMY" } } }] });

const nonstop = trip("nonstop", [seg("11", "DEL", "DXB", out, "06", { cT: 7000 }), seg("12", "DXB", "DEL", home, "20")]);
const marked = trip("marked", [seg("21", "DEL", "BOM", out, "06", { cT: 90 }), seg("22", "BOM", "DXB", out, "10"), seg("23", "DXB", "DEL", home, "09", { isRs: true })]);
const oneWayOnly = trip("one-way-only", [seg("31", "DEL", "DXB", out, "06")]);

let tripInfos: Record<string, unknown[]>;

describe("international round trips sold as one fare", () => {
  beforeEach(async () => {
    tripInfos = { COMBO: [nonstop, marked, oneWayOnly] };
    vi.stubEnv("SUPPLIER_MODE", "tripjack");
    vi.stubEnv("TRIPJACK_API_KEY", "test-key");
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      const ok = { status: { success: true, httpStatus: 200 } };
      const body = u.endsWith("/review")
        ? { ...ok, bookingId: "TJS9", tripInfos: [marked], totalPriceInfo: { totalFareDetail: { fC: { TF: 25000, BF: 20000, TAF: 5000 } } }, conditions: { st: 900 } }
        : { ...ok, searchResult: { tripInfos } };
      return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
    }));
    (await import("@/lib/search-cache")).clearSearchCache();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  const search = async (s = q) => (await import("@/lib/providers/tripjack/flights")).tripjackFlights.search(s);

  it("splits each fare into the way out and the way back", async () => {
    const res = await search();
    expect(res.return).toEqual([]);
    expect(res.onward.map((o) => o.fares[0].id)).toEqual(["nonstop", "marked"]);
    const [a, b] = res.onward.map((o) => toView(o, (f) => f.total));
    expect(a).toMatchObject({ stops: 0, durationMin: 200, back: { stops: 0, durationMin: 200, depart: `${home}T20:00` }, price: 25000 });
    expect(b).toMatchObject({ stops: 1, durationMin: 490, arrive: `${out}T10:50`, back: { stops: 0, depart: `${home}T09:00` } });
    expect(mostStops(b)).toBe(1);
  });

  it("keeps only fares that are non-stop both ways when asked", async () => {
    expect((await search({ ...q, directOnly: true })).onward.map((o) => o.fares[0].id)).toEqual(["nonstop"]);
  });

  it("uses the combined fares when only one of the separate lists has flights", async () => {
    tripInfos = { ONWARD: [oneWayOnly], RETURN: [], COMBO: [nonstop] };
    expect((await search()).onward.map((o) => o.fares[0].id)).toEqual(["nonstop"]);
  });

  it("books it with its single price id and keeps the two ways apart", async () => {
    const { searchFlights } = await import("@/lib/search/flights");
    const { createFlightDraft } = await import("@/lib/booking/service");
    await searchFlights(q);
    const b = await createFlightDraft({ channel: "B2C" }, q, ["marked"]);
    const it = JSON.parse(b.itinerary as unknown as string);
    expect(it.priceIds).toEqual(["marked"]);
    expect(it.option.segments.filter(isReturnSeg).map((s: { id: string }) => s.id)).toEqual(["23"]);
    expect(b.supplierFare).toBe(25000);
  });
});
