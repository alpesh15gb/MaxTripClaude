import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addDays, toDay } from "@/lib/format";
import type { FlightSearch } from "@/lib/providers/types";

// TripJack-shaped replies where every search hands out new price ids and old ids expire,
// like the real API does after a while.
const q: FlightSearch = { from: "DEL", to: "BOM", date: toDay(addDays(new Date(), 20)), pax: { adults: 1, children: 0, infants: 0 }, cabin: "ECONOMY" };
const reply = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

let searchCount = 0;
let reviewFare = 5000;
const paths: string[] = [];

function trip(gen: number) {
  return {
    sI: [{ id: "s1", fD: { aI: { code: "6E", name: "IndiGo", isLcc: true }, fN: "2001" }, da: { code: "DEL" }, aa: { code: "BOM" }, dt: `${q.date}T06:00`, at: `${q.date}T08:10`, duration: 130 }],
    totalPriceList: [
      { id: `G${gen}-saver`, fareIdentifier: "PUBLISHED", fd: { ADULT: { fC: { BF: 4000, TAF: 1000, TF: 5000 }, rT: 0, cc: "ECONOMY" } } },
      { id: `G${gen}-flexi`, fareIdentifier: "FLEXI", fd: { ADULT: { fC: { BF: 5000, TAF: 1000, TF: 6000 }, rT: 1, cc: "ECONOMY" } } },
    ],
  };
}

function fake(url: string, init: RequestInit): Response {
  const path = new URL(url).pathname;
  paths.push(path);
  const body = init.body ? JSON.parse(String(init.body)) : {};
  const ok = { status: { success: true, httpStatus: 200 } };
  if (path === "/fms/v1/air-search-all") {
    searchCount++;
    return reply({ ...ok, searchResult: { tripInfos: { ONWARD: [trip(searchCount)] } } });
  }
  if (path === "/fms/v1/review") {
    const id = body.priceIds[0] as string;
    if (!id.startsWith(`G${searchCount}-`)) return reply({ status: { success: false, httpStatus: 400 }, errors: [{ errCode: "2501", message: "Price id expired" }] }, 400);
    const t = trip(searchCount);
    return reply({ ...ok, bookingId: "TJS1", tripInfos: [{ ...t, totalPriceList: t.totalPriceList.filter((p) => p.id === id) }], totalPriceInfo: { totalFareDetail: { fC: { TF: reviewFare, BF: reviewFare - 1000, TAF: 1000 } } }, conditions: { st: 900 } });
  }
  return reply({ status: { success: false }, errors: [{ message: "unexpected " + path }] }, 404);
}

describe("cached TripJack flight search", () => {
  beforeEach(async () => {
    vi.stubEnv("SUPPLIER_MODE", "tripjack");
    vi.stubEnv("TRIPJACK_API_KEY", "test-key");
    vi.stubGlobal("fetch", vi.fn(async (u: string, i: RequestInit) => fake(u, i)));
    searchCount = 0;
    reviewFare = 5000;
    paths.length = 0;
    (await import("@/lib/search-cache")).clearSearchCache();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("answers a repeat search from the cache with no TripJack call", async () => {
    const { searchFlights } = await import("@/lib/search/flights");
    await searchFlights(q);
    const again = await searchFlights(q);
    expect(again.source).toBe("fresh");
    expect(paths.filter((p) => p.endsWith("air-search-all"))).toHaveLength(1);
  });

  it("re-finds the same flight and fare when a cached price id has expired, and flags a changed price", async () => {
    const { searchFlights } = await import("@/lib/search/flights");
    const { createFlightDraft } = await import("@/lib/booking/service");
    const first = await searchFlights(q);
    const flexi = first.value.onward[0].fares.find((f) => f.fareType === "Flexi")!;
    expect(flexi.id).toBe("G1-flexi");

    // Someone else's fresh search moves TripJack on; our shopper still holds the old id.
    await searchFlights(q, { fresh: true });
    reviewFare = 6150;
    const b = await createFlightDraft({ channel: "B2C" }, q, [flexi.id]);
    const it = JSON.parse(b.itinerary as unknown as string);
    expect(it.priceIds).toEqual(["G3-flexi"]);
    expect(it.fare.fareType).toBe("Flexi");
    expect(it.priceChanged).toEqual({ from: 6000, to: 6150 });
  });

  it("says the fare is gone when the flight can't be found again", async () => {
    const { createFlightDraft } = await import("@/lib/booking/service");
    await expect(createFlightDraft({ channel: "B2C" }, q, ["never-seen"])).rejects.toThrow(/no longer available/);
  });

  it("checks the fare again at payment once the airline's hold has run out", async () => {
    const { searchFlights } = await import("@/lib/search/flights");
    const { createFlightDraft, saveDetails, startCheckout } = await import("@/lib/booking/service");
    const { db } = await import("@/lib/db");
    await db.markupRule.deleteMany(); // rules left by other test files would change the totals
    const { value } = await searchFlights(q);
    let b = await createFlightDraft({ channel: "B2C" }, q, [value.onward[0].fares[0].id]);
    const input = { contact: { name: "Ravi Kumar", email: "ravi@example.com", phone: "9876543210" }, travellers: [{ type: "ADULT" as const, title: "Mr", firstName: "Ravi", lastName: "Kumar", gender: "M" }] };
    await saveDetails(b.id, input);
    const expire = async () => {
      const it = JSON.parse((await db.booking.findUniqueOrThrow({ where: { id: b.id } })).itinerary);
      await db.booking.update({ where: { id: b.id }, data: { itinerary: JSON.stringify({ ...it, sessionExpiresAt: new Date(Date.now() - 1000).toISOString() }) } });
    };

    // Same price: a new hold, and payment starts.
    await expire();
    await searchFlights(q, { fresh: true }); // TripJack moved on, old id expired
    const out = await startCheckout(b.id, "http://localhost");
    expect(out.kind).toBe("redirect");
    b = await db.booking.findUniqueOrThrow({ where: { id: b.id } });
    expect(Date.parse(JSON.parse(b.itinerary).sessionExpiresAt)).toBeGreaterThan(Date.now());

    // New price: the booking is updated and the shopper is asked to look before paying.
    await db.booking.update({ where: { id: b.id }, data: { status: "DRAFT" } });
    await expire();
    await searchFlights(q, { fresh: true });
    reviewFare = 5400;
    const before = b.total;
    await expect(startCheckout(b.id, "http://localhost")).rejects.toThrow(/raised this fare since you picked it\. Your total is now/);
    b = await db.booking.findUniqueOrThrow({ where: { id: b.id } });
    expect(b.supplierFare).toBe(5400);
    expect(b.total - before).toBe(400);
    expect(JSON.parse(b.itinerary).priceChanged).toEqual({ from: 5000, to: 5400 });
  });
});
