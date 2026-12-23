import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addDays, toDay } from "@/lib/format";
import type { FlightSearch } from "@/lib/providers/types";

const q: FlightSearch = { from: "DEL", to: "BOM", date: toDay(addDays(new Date(), 20)), pax: { adults: 1, children: 0, infants: 0 }, cabin: "ECONOMY" };
const seg = (id: string, from: string, to: string, stops = 0) => ({ id, fD: { aI: { code: "6E", name: "IndiGo" }, fN: id }, da: { code: from }, aa: { code: to }, dt: `${q.date}T06:00`, at: `${q.date}T08:10`, duration: 130, stops });
const trip = (id: string, sI: ReturnType<typeof seg>[]) => ({ sI, totalPriceList: [{ id, fareIdentifier: "PUBLISHED", fd: { ADULT: { fC: { BF: 4000, TAF: 1000, TF: 5000 }, cc: "ECONOMY" } } }] });
const trips = [trip("nonstop", [seg("1", "DEL", "BOM")]), trip("lands-once", [seg("2", "DEL", "BOM", 1)]), trip("connecting", [seg("3", "DEL", "JAI"), seg("4", "JAI", "BOM")])];

let sent: { searchQuery: { searchModifiers?: Record<string, unknown> } };

describe("non-stop flights from TripJack", () => {
  beforeEach(() => {
    vi.stubEnv("SUPPLIER_MODE", "tripjack");
    vi.stubEnv("TRIPJACK_API_KEY", "test-key");
    vi.stubGlobal("fetch", vi.fn(async (_u: string, i: RequestInit) => {
      sent = JSON.parse(String(i.body));
      return new Response(JSON.stringify({ status: { success: true, httpStatus: 200 }, searchResult: { tripInfos: { ONWARD: trips } } }), { status: 200, headers: { "content-type": "application/json" } });
    }));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("doesn't narrow a normal search, and counts landings on the way as stops", async () => {
    const { tripjackFlights } = await import("@/lib/providers/tripjack/flights");
    const res = await tripjackFlights.search(q);
    expect(sent.searchQuery.searchModifiers).toEqual({ isDirectFlight: false });
    expect(Object.fromEntries(res.onward.map((o) => [o.fares[0].id, o.stops]))).toEqual({ nonstop: 0, "lands-once": 1, connecting: 1 });
  });

  it("asks for direct flights only when the shopper does, and keeps only true non-stops", async () => {
    const { tripjackFlights } = await import("@/lib/providers/tripjack/flights");
    const res = await tripjackFlights.search({ ...q, directOnly: true });
    expect(sent.searchQuery.searchModifiers).toEqual({ isDirectFlight: true });
    expect(res.onward.map((o) => o.fares[0].id)).toEqual(["nonstop"]);
  });
});
