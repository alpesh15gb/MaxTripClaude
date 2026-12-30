import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { addDays, toDay } from "@/lib/format";
import type { HotelSearch } from "@/lib/providers/types";

// Shaped like the Hotel API v3 replies the earlier MaxTravel app handled.
const day = (n: number) => toDay(addDays(new Date(), n));
const q: HotelSearch = { city: "GOA", checkIn: day(20), checkOut: day(22), rooms: [{ adults: 2, children: 1, childAges: [6] }] };
const future = (n: number) => `${day(n)}T12:00`;

type Call = { url: string; method: string; body: Record<string, unknown> | undefined; key: string | null };
let calls: Call[] = [];
const reply = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

function fakeTripJack(url: string, init: RequestInit): Response {
  const u = new URL(url);
  const body = init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined;
  calls.push({ url, method: init.method ?? "GET", body, key: new Headers(init.headers).get("apikey") });
  const ok = { status: { success: true, httpStatus: 200 } };
  const option = (id: string, price: number, refundable: boolean) => ({
    optionId: id,
    optionType: "SINGLE",
    mealBasis: refundable ? "BREAKFAST" : "ROOM_ONLY",
    roomInfo: [{ id: "r1", name: "Deluxe Room", adults: 2, children: 1 }],
    pricing: { totalPrice: price, currency: "INR", mft: 120 },
    inventory: { available: true },
    inclusions: ["Free WiFi"],
    cancellation: refundable ? { isRefundable: true, penalties: [{ from: future(-1), to: future(15), amount: 0 }, { from: future(15), to: future(20), amount: price }] } : { isRefundable: false, penalties: [] },
  });
  switch (u.pathname) {
    case "/hms/v3/content/fetch-city-regionIds":
      if (!u.searchParams.get("cursor"))
        return reply({ ...ok, hotelCityRegionIds: [{ cityRegionId: 111, cityName: "Goa", countryName: "India", fullRegionName: "Goa, India" }, { cityRegionId: 999, cityName: "Goa", countryName: "Portugal", fullRegionName: "x" }], hasMore: true, nextCursor: "p2" });
      return reply({ ...ok, hotelCityRegionIds: [{ cityRegionId: "112", cityName: "North Goa", countryName: "India", fullRegionName: "North Goa, India" }, { cityRegionId: 222, cityName: "Bangalore", countryName: "India", fullRegionName: "Bangalore, India" }], hasMore: false });
    case "/hms/v3/content/fetch-hotel-mapping":
      return reply({ ...ok, hotels: [{ tjHotelId: "5001" }, { tjHotelId: 5002 }, { tjHotelId: "5003" }], pageable: { totalPages: 1 } });
    case "/hms/v3/hotel/listing":
      return reply({
        ...ok,
        correlationId: "corr-1",
        hotels: [
          { hotelId: 5001, name: "Sea Breeze Resort", options: [option("o-a", 9000, true), option("o-b", 7000, false)] },
          { hotelId: "5002", name: "Sold Out Inn", options: [{ ...option("o-c", 5000, false), inventory: { available: false } }] },
          { hotelId: 5003, name: "Palm Stay", options: [option("o-d", 6000, true)] },
        ],
      });
    case "/hms/v3/content/fetch-hotel-content":
      return reply({
        ...ok,
        hotels: (body!.hotelIds as string[]).map((id) => ({
          tjHotelId: id,
          name: `Content ${id}`,
          star_rating: "4",
          property_type: { name: "Resort" },
          locale: { address: { city: "Calangute", fulladdr: "Beach Road, Calangute, North Goa, Goa 403516" } },
          images: [{ is_hero_image: true, links: { XXL: { href: `https://i.travelapi.com/lodging/${id}.jpg` } } }],
          amenities: { a: { name: "Pool" }, b: { name: "Spa" } },
          descriptions: { default: JSON.stringify({ Overview: "<p>Steps from the <b>beach</b>.</p>" }) },
        })),
      });
    case "/hms/v3/hotel/pricing":
      return reply({ ...ok, correlationId: "corr-1", reviewHash: "hash-xyz", options: [option("p-1", 9200, true), option("p-2", 7100, false)] });
    case "/hms/v3/hotel/review":
      return reply({ ...ok, bookingId: "TJS209999", option: { ...option("p-1-new", 9300, true) } });
    case "/oms/v3/hotel/book":
      return reply({ ...ok, bookingId: body!.bookingId });
    case "/oms/v3/hotel/booking-details":
      return reply({ ...ok, order: { bookingId: body!.bookingId, status: "SUCCESS" } });
    default:
      if (u.pathname.startsWith("/oms/v3/hotel/cancel-booking/")) return reply(ok);
      return reply({ status: { success: false }, errors: [{ errCode: "404", message: "unknown path" }] }, 404);
  }
}

beforeEach(async () => {
  calls = [];
  vi.resetModules();
  const { db } = await import("@/lib/db");
  await db.searchSnapshot.deleteMany({ where: { key: { startsWith: "TJ-HOTEL-REGIONS" } } });
  delete (globalThis as { __tjHotel?: unknown }).__tjHotel;
  // A leftover separate hotel key must be ignored: one TripJack key covers every product.
  vi.stubEnv("TRIPJACK_HOTEL_API_KEY", "old-hotel-key");
  vi.stubEnv("TRIPJACK_API_KEY", "one-key");
  vi.stubEnv("TMPDIR", `/tmp/tjh-test-${Math.random().toString(36).slice(2)}`);
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => fakeTripJack(url, init)));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("TripJack hotels (API v3)", () => {
  it("searches by TripJack region, prices rooms, reviews and books on the v3 hosts with the one TripJack key", async () => {
    const { mkdir } = await import("node:fs/promises");
    await mkdir(process.env.TMPDIR!, { recursive: true });
    const { tripjackHotels, warmHotelStatic, pace } = await import("@/lib/providers/tripjack/hotels");
    pace.gap = 1;
    await warmHotelStatic(["GOA"]); // reads the whole city list, as at start-up

    const list = await tripjackHotels.search(q);
    expect(list.map((h) => h.id)).toEqual(["5003", "5001"]); // sold-out hotel dropped, cheapest first
    const palm = list[0];
    expect(palm.name).toBe("Palm Stay");
    expect(palm.totalFrom).toBe(6000);
    expect(palm.fromPrice).toBe(3000);
    expect(palm.stars).toBe(4);
    expect(palm.image).toBe("https://i.travelapi.com/lodging/5003.jpg");
    expect(palm.tags).toContain("Free cancellation");

    const mapping = calls.find((c) => c.url.includes("fetch-hotel-mapping"))!;
    expect(mapping.body).toEqual({ regionIds: ["111", "112"], page: 0, size: 100 });
    const listing = calls.find((c) => c.url.includes("/hotel/listing"))!;
    expect(listing.url.startsWith("https://apitest-hms.tripjack.com/")).toBe(true);
    expect(listing.body).toMatchObject({ hids: [5001, 5002, 5003], nationality: "106", currency: "INR", rooms: [{ adults: 2, children: 1, childAge: [6] }] });
    expect(calls.every((c) => c.key === "one-key")).toBe(true);

    const d = await tripjackHotels.detail("5001", q);
    expect(d!.rooms.map((r) => [r.id, r.total, r.refundable])).toEqual([["p-2", 7100, false], ["p-1", 9200, true]]);
    expect(d!.description).toMatch(/^Steps from the beach/);
    // No room type photos in the content: every room shows the hotel's own photo, never a drawing.
    expect(d!.rooms.every((r) => r.photos?.[0]?.url === "https://i.travelapi.com/lodging/5001.jpg")).toBe(true);
    // A plain day the site's date helpers can format (a text date here crashed the hotel page).
    expect(d!.rooms.find((x) => x.id === "p-1")!.freeCancelUntil).toBe(day(15));
    const pricing = calls.find((c) => c.url.includes("/hotel/pricing"))!;
    expect(pricing.body).toMatchObject({ hid: "5001", correlationId: "corr-1" });

    const r = await tripjackHotels.review("5001", "p-1", q);
    const review = calls.find((c) => c.url.includes("/hotel/review"))!;
    expect(review.body).toEqual({ hid: "5001", optionId: "p-1", reviewHash: "hash-xyz", correlationId: "corr-1" });
    expect(r.supplierRef).toBe("TJS209999");
    expect(r.total).toBe(9300);
    expect(r.priceChanged).toBe(true);
    expect(r.oldTotal).toBe(9200);
    expect(r.hotel.name).toBe("Sea Breeze Resort");
    expect(r.cancellation).toMatch(/^Free cancellation until /);

    const b = await tripjackHotels.book({
      supplierRef: r.supplierRef,
      amount: 9300,
      travellers: [
        { title: "Mr", firstName: "Ravi", lastName: "Kumar", type: "ADULT" },
        { title: "Mrs", firstName: "Asha", lastName: "Kumar", type: "ADULT" },
        { title: "Master", firstName: "Dev", lastName: "Kumar", type: "CHILD" },
      ],
      contact: { email: "ravi@example.com", phone: "+91 98765 43210", name: "Ravi Kumar" },
    });
    expect(b).toMatchObject({ ok: true, status: "CONFIRMED", supplierRef: "TJS209999" });
    const book = calls.find((c) => c.url.includes("/oms/v3/hotel/book"))!;
    expect(book.url.startsWith("https://apitest-hotel-booker.tripjack.com/")).toBe(true);
    expect(book.body).toMatchObject({ bookingId: "TJS209999", type: "HOTEL", paymentInfos: [{ amount: 9300 }], deliveryInfo: { contacts: ["9876543210"], code: ["+91"] } });

    // The penalty slabs are kept so a later cancellation refunds by the hotel's own rules.
    expect(r.penalties?.length).toBeGreaterThan(0);
    // The test hotel still reads as booked, so the cancellation waits for the hotel to settle it.
    await expect(tripjackHotels.cancel!("TJS209999")).resolves.toMatchObject({ ok: true, pending: true });
    expect(calls.some((c) => c.url === "https://apitest-hotel-booker.tripjack.com/oms/v3/hotel/cancel-booking/TJS209999")).toBe(true);
  });

  it("asks to pick the room again when the room prices have expired", async () => {
    const { tripjackHotels } = await import("@/lib/providers/tripjack/hotels");
    await expect(tripjackHotels.review("5001", "unknown-option", q)).rejects.toMatchObject({ code: "ROOM_EXPIRED" });
  });

  it("uses fixed region ids when they are configured, without reading the city list", async () => {
    vi.stubEnv("TRIPJACK_HOTEL_REGION_IDS", JSON.stringify({ GOA: ["777"] }));
    const { tripjackHotels } = await import("@/lib/providers/tripjack/hotels");
    await tripjackHotels.search(q);
    expect(calls.some((c) => c.url.includes("fetch-city-regionIds"))).toBe(false);
    expect(calls.find((c) => c.url.includes("fetch-hotel-mapping"))!.body).toMatchObject({ regionIds: ["777"] });
  });

  it("reports TripJack's own error message", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply({ status: { success: false, httpStatus: 403 }, errors: [{ errCode: "1008", message: "Invalid apikey" }] }, 403)));
    vi.stubEnv("TRIPJACK_HOTEL_REGION_IDS", JSON.stringify({ GOA: ["777"] }));
    const { tripjackHotels } = await import("@/lib/providers/tripjack/hotels");
    await expect(tripjackHotels.search(q)).rejects.toMatchObject({ message: "Invalid apikey", code: "1008" });
  });

  it("shows the hotel with no rooms when TripJack has none for the dates", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit) =>
        new URL(url).pathname === "/hms/v3/hotel/pricing" ? reply({ status: { success: true, httpStatus: 200 }, options: [] }) : fakeTripJack(url, init),
      ),
    );
    const { tripjackHotels } = await import("@/lib/providers/tripjack/hotels");
    const d = await tripjackHotels.detail("5001", q);
    expect(d!.rooms).toEqual([]);
    expect(d!.name).toBe("Content 5001");
  });
});

describe("TripJack's city list", () => {
  const LIST = "fetch-city-regionIds";
  const cursors = () => calls.filter((c) => c.url.includes(LIST)).map((c) => new URL(c.url).searchParams.get("cursor"));
  const tooMany = () => reply({ status: { success: false, httpStatus: 429 }, errors: [{ errCode: "429", message: "Too many requests" }] }, 429);
  /** Refuses the city list `times` times, from the second page on. */
  const refusing = (times: number) =>
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
      const r = fakeTripJack(url, init);
      return url.includes("cursor=p2") && times-- > 0 ? tooMany() : r;
    }));
  const load = async (retry: number[]) => {
    vi.resetModules();
    delete (globalThis as { __tjHotel?: unknown }).__tjHotel;
    const m = await import("@/lib/providers/tripjack/hotels");
    Object.assign(m.pace, { gap: 1, retry });
    return m;
  };

  it("asks for a refused page again instead of failing or starting over", async () => {
    refusing(2);
    const { tripjackHotels } = await load([1, 1, 1]);
    expect(await tripjackHotels.search(q)).toHaveLength(2);
    expect(cursors()).toEqual([null, "p2", "p2", "p2"]);
  });

  it("waits and goes on when TripJack's server fails, with a smaller page if it keeps failing", async () => {
    let bad = 3;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
      const r = fakeTripJack(url, init);
      return url.includes("cursor=p2") && bad-- > 0 ? new Response("<html>Service Unavailable</html>", { status: bad ? 503 : 502 }) : r;
    }));
    const { tripjackHotels, warmHotelStatic } = await load([1, 1, 1]);
    expect(await warmHotelStatic(["GOA"])).toBe(1);
    expect(calls.filter((c) => c.url.includes(LIST)).map((c) => new URL(c.url).searchParams.get("limit"))).toEqual(["2000", "2000", "2000", "500", "500"]);
    expect(await tripjackHotels.search(q)).toHaveLength(2);
  });

  it("goes on from the saved page after a restart, and keeps the finished list for the next one", async () => {
    refusing(1);
    await expect((await load([])).tripjackHotels.search(q)).rejects.toMatchObject({ httpStatus: 429 });
    calls = [];
    expect(await (await load([])).tripjackHotels.search(q)).toHaveLength(2);
    expect(cursors()).toEqual(["p2"]);
    expect(calls.find((c) => c.url.includes("fetch-hotel-mapping"))!.body).toMatchObject({ regionIds: ["111", "112"] });
    calls = [];
    expect(await (await load([])).tripjackHotels.search(q)).toHaveLength(2);
    expect(cursors()).toEqual([]);
  });

  it("doesn't remember an empty answer until the next restart", async () => {
    let empty = true;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => (empty && url.includes(LIST) ? reply({ status: { success: true, httpStatus: 200 }, hotelCityRegionIds: [], hasMore: false }) : fakeTripJack(url, init))));
    await db.searchSnapshot.deleteMany({ where: { key: { startsWith: "TJ-HOTEL-REGIONS|" } } });
    const { tripjackHotels } = await load([]);
    expect(await tripjackHotels.search(q)).toHaveLength(0);
    empty = false;
    expect(await tripjackHotels.search({ ...q, checkOut: day(23) })).toHaveLength(2);
  });

  it("searches a city that has turned up already, and asks shoppers of the others to come back", async () => {
    refusing(1);
    const { tripjackHotels, warmHotelStatic } = await load([2500]);
    const warm = warmHotelStatic(["GOA"]);
    await vi.waitFor(() => expect(cursors()).toEqual([null, "p2"]));
    await new Promise((r) => setTimeout(r, 200));
    const mapped = () => calls.filter((c) => c.url.includes("fetch-hotel-mapping")).map((c) => c.body!.regionIds);
    // Goa is on the first page, Bengaluru only on the refused one.
    expect(await tripjackHotels.search(q)).toHaveLength(2);
    expect(mapped()).toEqual([["111"]]);
    await expect(tripjackHotels.search({ ...q, city: "BLR" })).rejects.toMatchObject({ code: "WARMING" });
    await warm;
    // Once the list is complete, every region of the city is used.
    expect(mapped().at(-1)).toEqual(["111", "112"]);
    expect(await tripjackHotels.search({ ...q, city: "BLR" })).toHaveLength(2);
  });
});

describe("date formatting", () => {
  it("shows text that isn't a date as it is instead of throwing", async () => {
    const { fmtDate, fmtDateTime } = await import("@/lib/format");
    expect(fmtDate("20 Dec, 14:00 IST", { day: "numeric", month: "short" })).toBe("20 Dec, 14:00 IST");
    expect(fmtDateTime("soon")).toBe("soon");
    expect(fmtDate("2026-12-20", { day: "numeric", month: "short" })).toBe("20 Dec");
  });
});
