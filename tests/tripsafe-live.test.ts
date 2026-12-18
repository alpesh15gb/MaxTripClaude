import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tripsafe } from "@/lib/providers/tripsafe";
import { destinationCountries } from "@/lib/providers/tripsafe/countries";
import type { InsuranceSearch } from "@/lib/providers/types";

const q: InsuranceSearch = { tripType: "INTERNATIONAL", destination: "Dubai, UAE", startDate: "2027-03-10", endDate: "2027-03-17", travellers: 2, ages: [34, 30] };
let calls: { url: string; method: string; body?: Record<string, unknown>; key: string | null }[] = [];
let price = 1180;
const ok = (data: unknown) => new Response(JSON.stringify({ success: true, data }), { status: 200, headers: { "content-type": "application/json" } });

function fakeTripSafe(url: string, init: RequestInit): Response {
  const u = new URL(url);
  const body = init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined;
  calls.push({ url, method: init.method ?? "GET", body, key: new Headers(init.headers).get("apikey") });
  if (u.pathname === "/insurance/v2/search")
    return ok({
      searchId: "TS-SEARCH-" + calls.length,
      productInfo: [
        { productId: "P-BASIC", productName: "Classic", insuranceProvider: "ICICI Lombard", fareDetails: { totalFare: 640 }, productBenefits: [{ name: "Medical expenses", sumInsured: "$50,000", visibility: "BANNER" }] },
        { productId: "P-PLUS", productName: "Classic Super", insuranceProvider: "ICICI Lombard", fareDetails: { totalFare: price }, productBenefits: [{ name: "Medical expenses", sumInsured: "$100,000", visibility: "BANNER" }, { name: "Loss of passport", sumInsured: "$250" }] },
      ],
    });
  if (u.pathname === "/insurance/v2/booking") return ok({ bookingId: "TJI123456789", status: "IN_PROGRESS" });
  if (u.pathname === "/insurance/v2/booking/TJI123456789") return ok({ bookingId: "TJI123456789", status: "SUCCESS", productInfo: { insuranceTravellerInfos: [{ policyId: "POL-1" }, { policyId: "POL-2" }] } });
  return new Response("{}", { status: 404 });
}

beforeEach(() => {
  calls = [];
  price = 1180;
  vi.stubEnv("SUPPLIER_MODE", "tripjack");
  vi.stubEnv("TRIPJACK_API_KEY", "one-key");
  vi.stubEnv("TRIPJACK_BASE_URL", "https://apitest.tripjack.com");
  vi.stubEnv("TRIPJACK_PAY_USER_ID", "77");
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => fakeTripSafe(url, init)));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const travellers = [
  { title: "Mr", firstName: "Ravi", lastName: "Kumar", type: "ADULT" as const, dob: "1992-05-01", passportNo: "P1234567" },
  { title: "Ms", firstName: "Asha", lastName: "Kumar", type: "ADULT" as const, dob: "1996-08-12", passportNo: "P7654321" },
];

describe("TripSafe live", () => {
  it("reads country codes from what customers type", () => {
    expect(destinationCountries("Dubai, UAE")).toEqual(["AE"]);
    expect(destinationCountries("France, Italy")).toEqual(["FR", "IT"]);
    expect(destinationCountries("USA & Canada")).toEqual(["US", "CA"]);
    expect(destinationCountries("Europe")).toEqual([]);
  });

  it("quotes plans from TripSafe with the one TripJack key", async () => {
    const plans = await tripsafe.quote(q);
    expect(plans.map((p) => [p.id, p.premium])).toEqual([["P-BASIC", 640], ["P-PLUS", 1180]]);
    expect(plans.find((p) => p.recommended)?.id).toBe("P-PLUS");
    expect(calls[0].key).toBe("one-key");
    expect(calls[0].url).toBe("https://apitest.tripjack.com/insurance/v2/search");
    expect(calls[0].body).toMatchObject({ startDate: "2027-03-10", endDate: "2027-03-17", destinations: [{ key: "AE", type: "COUNTRY" }], journeyType: "INTERNATIONAL" });
    expect((calls[0].body!.travellerDobs as string[]).length).toBe(2);
  });

  it("asks for a country when the destination isn't one", async () => {
    await expect(tripsafe.quote({ ...q, destination: "Europe" })).rejects.toThrow(/country/);
  });

  it("issues the policy from the TripJack wallet", async () => {
    const [, plan] = await tripsafe.quote(q);
    calls = [];
    const r = await tripsafe.book({ supplierRef: "INS1", amount: 1180, travellers, contact: { email: "ravi@example.com", phone: "+91 90000 00000", name: "Ravi" }, extra: { search: q, plan } });
    expect(r).toMatchObject({ ok: true, status: "CONFIRMED", supplierRef: "TJI123456789", confirmationNo: "POL-1, POL-2" });
    const book = calls.find((c) => c.url.endsWith("/insurance/v2/booking"))!;
    expect(book.body).toMatchObject({ productId: "P-PLUS", paymentOptions: { payUserId: "77", paymentMedium: "WALLET" } });
    expect((book.body!.travellerInfos as { dob: string }[]).map((t) => t.dob)).toEqual(["1992-05-01", "1996-08-12"]);
  });

  it("stops if the price went up for the real dates of birth", async () => {
    const [, plan] = await tripsafe.quote(q);
    price = 1500;
    await expect(tripsafe.book({ supplierRef: "INS1", amount: 1180, travellers, contact: { email: "r@example.com", phone: "9000000000", name: "R" }, extra: { search: q, plan } })).rejects.toThrow(/price changed/);
    expect(calls.some((c) => c.url.endsWith("/insurance/v2/booking"))).toBe(false);
  });

  it("leaves the policy to staff when no wallet user is set", async () => {
    vi.stubEnv("TRIPJACK_PAY_USER_ID", "");
    vi.stubEnv("TRIPJACK_CABS_AGENT_ID", "");
    const [, plan] = await tripsafe.quote(q);
    calls = [];
    const r = await tripsafe.book({ supplierRef: "INS1", amount: 1180, travellers, contact: { email: "r@example.com", phone: "9000000000", name: "R" }, extra: { search: q, plan } });
    expect(r.status).toBe("PENDING");
    expect(calls).toHaveLength(0);
  });
});
