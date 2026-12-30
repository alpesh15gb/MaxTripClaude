import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it, vi } from "vitest";

// The site with visa help, insurance and trips abroad switched off, as it was for PhonePe's review. The switches
// are read fresh here, because the shared test setup turns everything on.
vi.resetModules();
const day = (n: number) => new Date(Date.now() + n * 86400_000).toISOString().slice(0, 10);
const flight = (from: string, to: string) => ({ from, to, date: day(10), pax: { adults: 1, children: 0, infants: 0 }, cabin: "ECONOMY" });

describe("services that are switched off", () => {
  beforeAll(async () => {
    const { OFFER } = await import("@/lib/site/offer");
    expect(OFFER).toEqual({ visa: true, insurance: true, international: true }); // what the site sells now
    Object.assign(OFFER, { visa: false, insurance: false, international: false });
  });

  it("are missing from the menus, the sitemap and the airport and city lists", async () => {
    const { PRODUCTS, ENQUIRIES } = await import("@/components/site/nav");
    expect(PRODUCTS.map((p) => p.key)).toEqual(["flights", "hotels", "cabs"]);
    expect(ENQUIRIES.map((p) => p.key)).toEqual(["tours"]);
    const urls = (await import("@/app/sitemap")).default().map((u) => u.url).join("\n");
    expect(urls).not.toMatch(/visa|insurance|dubai|singapore|bangkok|bali|doha|kuala/i);
    expect(urls).toContain("/flights/hyderabad-to-new-delhi");
    const { searchAirports, searchCities } = await import("@/lib/providers/mock/data");
    const { searchAllAirports } = await import("@/lib/airports");
    expect(searchAirports("dubai")).toEqual([]);
    expect(searchAllAirports("london").filter((a) => a.country !== "India")).toEqual([]);
    expect(searchAllAirports("mumbai")[0].code).toBe("BOM");
    expect(searchCities("dubai")).toEqual([]);
    expect(searchCities("", 50).every((c) => c.country === "India")).toBe(true);
  });

  it("answer page not found at their own address, and nothing else does", async () => {
    const { middleware } = await import("@/middleware");
    const { NextRequest } = await import("next/server");
    const to = (p: string) => middleware(new NextRequest(`https://maxtravel.in${p}`)).headers.get("x-middleware-rewrite");
    for (const p of ["/visa", "/insurance", "/insurance?trip=INTERNATIONAL&dest=Dubai"]) expect(to(p), p).toContain("/no-such-page");
    for (const p of ["/", "/flights", "/tours", "/hotels"]) expect(to(p), p).toBeNull();
  });

  it("aren't asked for by the server's check of a new version", async () => {
    const { pageOff } = await import("@/lib/site/offer");
    for (const f of ["deploy/vps/maxtravel-docker.sh", "deploy/vps/maxtravel-deploy.sh"]) {
      const line = readFileSync(f, "utf8").split("\n").find((l) => l.includes('"/hotels" "/cabs"'))!;
      const paths = [...line.matchAll(/"(\/[^"]*)"/g)].map((m) => m[1]);
      expect(paths, f).toContain("/tours");
      expect(paths.filter(pageOff), f).toEqual([]);
    }
  });

  it("can't be reached with a typed or old address", async () => {
    const { parseFlightSearch } = await import("@/lib/flight-search-params");
    const { parseHotelSearch } = await import("@/lib/search-params");
    const { parseRouteSlug } = await import("@/lib/site/routes");
    const { parseCitySlug } = await import("@/lib/site/cities");
    expect(parseFlightSearch({ from: "HYD", to: "DXB" })).toBeNull();
    expect(parseFlightSearch({ from: "HYD", to: "DEL" })).not.toBeNull();
    expect(parseHotelSearch({ city: "DXB" })).toBeNull();
    expect(parseHotelSearch({ city: "GOA" })).not.toBeNull();
    expect(parseRouteSlug("hyderabad-to-dubai")).toBeNull();
    expect(parseCitySlug("dubai")).toBeNull();
  });

  it("can't be booked by sending the form directly", async () => {
    const { checkedSearch } = await import("@/lib/booking/search-schema");
    expect(checkedSearch("FLIGHT", flight("HYD", "DEL"))).not.toBeNull();
    expect(checkedSearch("FLIGHT", flight("HYD", "DXB"))).toBeNull();
    expect(checkedSearch("FLIGHT", flight("LHR", "HYD"))).toBeNull();
    const stay = { checkIn: day(10), checkOut: day(12), rooms: [{ adults: 2, children: 0 }] };
    expect(checkedSearch("HOTEL", { city: "GOA", ...stay })).not.toBeNull();
    expect(checkedSearch("HOTEL", { city: "SIN", ...stay })).toBeNull();
    expect(checkedSearch("INSURANCE", { tripType: "INTERNATIONAL", destination: "Dubai", startDate: day(10), endDate: day(15), travellers: 1, ages: [30] })).toBeNull();
    const { coverEnabled } = await import("@/lib/booking/flight-cover");
    expect(coverEnabled()).toBe(false);
  });

  it("can't be paid for from a checkout that was opened before", async () => {
    const { createFlightDraft, createInsuranceDraft, saveDetails, startCheckout } = await import("@/lib/booking/service");
    const { OFFER } = await import("@/lib/site/offer");
    const { searchFlights } = await import("@/lib/search/flights");
    const { db } = await import("@/lib/db");
    const actor = { userId: null, channel: "B2C" as const, sessionId: "offer-test" };
    const pay = async (id: string) => {
      const t = { type: "ADULT" as const, title: "Mr", firstName: "Asha", lastName: "Rao", gender: "M" as const, dob: "1990-01-01", passportNo: "A1234567", passportExpiry: "2035-01-01", nationality: "IN" };
      await saveDetails(id, { travellers: [t], contact: { name: "Asha Rao", email: "asha@example.com", phone: "9876543210" } } as never);
      return startCheckout(id, "http://localhost:3000");
    };
    const draft = async (from: string, to: string) => {
      const q = flight(from, to) as never;
      const best = (await searchFlights(q)).value.onward[0];
      return createFlightDraft(actor, q, [best.fares[0].id]);
    };
    Object.assign(OFFER, { insurance: true, international: true });
    const abroad = await draft("HYD", "DXB");
    const { insurance } = await import("@/lib/providers");
    const cover = { tripType: "INTERNATIONAL" as const, destination: "Dubai", startDate: day(10), endDate: day(15), travellers: 1, ages: [36] };
    const policy = await createInsuranceDraft(actor, cover, (await insurance().quote(cover))[0].id);
    Object.assign(OFFER, { insurance: false, international: false });
    await expect(pay(abroad.id)).rejects.toThrow(/don't offer/);
    await expect(pay(policy.id)).rejects.toThrow(/don't offer/);
    expect(await db.payment.count({ where: { bookingId: { in: [abroad.id, policy.id] } } })).toBe(0);
    const home = await draft("HYD", "DEL");
    expect((await pay(home.id)).kind).toBe("redirect");
  });

  it("aren't taken as enquiries, while holidays in India are", async () => {
    const { createEnquiry, tourSchema } = await import("@/lib/enquiry");
    expect((await createEnquiry({ kind: "VISA" }, {})).ok).toBe(false);
    const tour = (destination: string) => tourSchema.safeParse({ kind: "TOUR", destination, flexible: true, nights: 4, adults: 2, children: 0, consent: "on", name: "Asha Rao", phone: "9876543210", email: "asha@example.com" }).success;
    for (const d of ["Dubai", "Bali for a week", "Singapore, Malaysia"]) expect(tour(d), d).toBe(false);
    for (const d of ["Kashmir", "Goa", "Kerala and Coorg", "Hyderabad"]) expect(tour(d), d).toBe(true);
    const { TOUR_IDEAS } = await import("@/lib/enquiry-options");
    expect(TOUR_IDEAS).toContain("Kerala");
    expect(TOUR_IDEAS).not.toContain("Dubai");
    expect(TOUR_IDEAS).not.toContain("Europe");
  });
});
