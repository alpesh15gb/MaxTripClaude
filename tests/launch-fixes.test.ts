import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => new Map<string, string>());
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (n: string) => (jar.has(n) ? { name: n, value: jar.get(n)! } : undefined), set: (n: string, v: string) => void jar.set(n, v), delete: (n: string) => void jar.delete(n) }),
  headers: async () => new Headers(),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

import { FareFacts } from "@/components/flights/flight-card";
import type { VFare } from "@/components/flights/model";
import { chargeCompany, fulfill, recheckPendingBookings, startCheckout } from "@/lib/booking/service";
import { offlineReason, saleKey } from "@/lib/booking/sales";
import { customerStatus } from "@/lib/booking/types";
import { db } from "@/lib/db";
import { createEnquiry } from "@/lib/enquiry";
import { validGstin } from "@/lib/gstin";
import { areaOf, splitAmenities } from "@/lib/hotels/text";
import { barcodeText, flightLabel } from "@/lib/booking/ticket";
import { Field, Input, Select } from "@/components/ui";
import { mergeSameFlights, tidyBaggage } from "@/lib/providers/tripjack/flights";
import { SupplierError, type FareOption, type FlightOption, type FlightSegment } from "@/lib/providers/types";

const RAW = "An unexpected internal error occurred. This has been logged; retry with standard backoff.";
const day = (n: number) => new Date(Date.now() + n * 86400_000).toISOString().slice(0, 10);
const TJ = { SUPPLIER_MODE: "tripjack", TRIPJACK_API_KEY: "k" };
const env = (o: Record<string, string>) => Object.entries(o).forEach(([k, v]) => vi.stubEnv(k, v));
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
let calls: string[] = [];
const supplier = (answer: (path: string) => Response) =>
  vi.stubGlobal("fetch", vi.fn(async (u: string | URL) => {
    const path = new URL(String(u)).pathname;
    calls.push(path);
    return answer(path);
  }));

const ITINERARY: Record<string, unknown> = {
  FLIGHT: { kind: "FLIGHT", search: { from: "DEL", to: "BOM", date: day(9), pax: { adults: 1, children: 0, infants: 0 }, cabin: "ECONOMY" }, option: { segments: [] }, fare: {} },
  HOTEL: { kind: "HOTEL", search: { city: "GOI", checkIn: day(9), checkOut: day(10), rooms: [{ adults: 1, children: 0 }] }, hotel: { name: "H", city: "Goa", stars: 3 } },
  CAB: { kind: "CAB", search: { tripType: "AIRPORT", from: "a", to: "b", date: day(9), time: "09:00" }, cab: { id: "x", quote: { quotationId: "q" } } },
  INSURANCE: { kind: "INSURANCE", search: { tripType: "INTERNATIONAL", destination: "France", startDate: day(9), endDate: day(12), travellers: 1, ages: [40] }, plan: { id: "LIVE1", premium: 90 } },
};
const make = (product: string, over: Record<string, unknown> = {}) =>
  db.booking.create({
    data: { ref: `LF${Math.random().toString(36).slice(2, 9).toUpperCase()}`, product, channel: "B2C", status: "DRAFT", title: "Trip", subtitle: "dates", supplier: "TRIPJACK", supplierRef: "TJS1", contactEmail: "a@a.test", contactPhone: "9876543210", contactName: "A B", travellers: '[{"type":"ADULT","title":"Mr","firstName":"A","lastName":"B"}]', itinerary: JSON.stringify(ITINERARY[product]), supplierFare: 90, total: 100, ...over },
  });
const paid = async (product: string, over: Record<string, unknown> = {}) => {
  const b = await make(product, { status: "PENDING_PAYMENT", ...over });
  await db.payment.create({ data: { bookingId: b.id, provider: "MOCK", test: true, merchantTxnId: `M${b.id}`, amount: 100, status: "SUCCESS", gid: "g" } });
  return b;
};
const read = (id: string) => db.booking.findUniqueOrThrow({ where: { id }, include: { payments: true } });

beforeEach(() => {
  calls = [];
});
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await db.setting.deleteMany({ where: { key: { startsWith: "sell." } } });
  await db.booking.updateMany({ where: { ref: { startsWith: "LF" }, status: "PENDING_PAYMENT" }, data: { status: "CANCELLED" } });
});

describe("a paid hotel the supplier answers with an error", () => {
  it("keeps the supplier's words from the customer, tells the desk at once, and confirms later", async () => {
    env(TJ);
    let up = false;
    supplier((p) => (up && p.endsWith("booking-details") ? reply({ status: { success: true }, order: { status: "SUCCESS" } }) : reply({ status: { success: false }, errors: [{ errCode: "500", message: RAW }] }, 500)));
    const b = await paid("HOTEL");
    await fulfill(b.id);
    const waiting = await read(b.id);
    expect(waiting.status).toBe("PENDING_PAYMENT");
    expect(waiting.failureReason).toBe("Your stay is being confirmed with the hotel");
    expect(customerStatus(waiting)).toBe("Being confirmed");
    expect((await db.alertLog.findUniqueOrThrow({ where: { key: `pending:${b.id}` } })).last).toContain(RAW);
    expect(calls.filter((c) => c.endsWith("/hotel/book"))).toHaveLength(1); // never sent twice
    expect(waiting.payments[0]).toMatchObject({ status: "SUCCESS", refundDue: 0 });

    up = true;
    await recheckPendingBookings();
    expect((await read(b.id)).status).toBe("CONFIRMED");
    expect(calls.filter((c) => c.endsWith("/hotel/book"))).toHaveLength(1);
  });

  it("puts a plain sentence in place of supplier text and set-up errors, and keeps our own messages", () => {
    const e = SupplierError.said(RAW, "500", undefined, 500);
    expect(e.message).toBe(RAW);
    for (const x of [e, new SupplierError("TRIPJACK_API_KEY is not set", "CONFIG"), new SupplierError("Cab request failed: ECONNRESET", "NETWORK")]) expect(x.forShopper).toMatch(/^We couldn't complete this/);
    expect(new SupplierError("Room no longer available", "ROOM_UNAVAILABLE").forShopper).toBe("Room no longer available");
  });
});

describe("a policy still being issued", () => {
  const issuing = (status: string) => supplier(() => reply({ success: true, data: { bookingId: "TJS900", status, productInfo: { insuranceTravellerInfos: [{ policyId: "POL-1" }] } } }));
  it("is confirmed by the background check once TripSafe has issued it", async () => {
    env(TJ);
    issuing("SUCCESS");
    const b = await paid("INSURANCE", { supplierRef: "TJS900", invoiceNo: `LF-A-${Date.now()}` });
    await recheckPendingBookings();
    expect(await read(b.id)).toMatchObject({ status: "CONFIRMED", pnr: "POL-1" });
  });
  it("is closed and its refund waits for staff when TripSafe refused it", async () => {
    env({ ...TJ, REFUNDS: "" });
    issuing("FAILED");
    const b = await paid("INSURANCE", { supplierRef: "TJS901", invoiceNo: `LF-B-${Date.now()}` });
    await recheckPendingBookings();
    const now = await read(b.id);
    expect(now.status).toBe("FAILED");
    expect(now.payments[0]).toMatchObject({ status: "SUCCESS", refundDue: 100, refunded: 0 });
  });
  it("stays waiting while TripSafe works on it, or when TripSafe never got the order", async () => {
    env(TJ);
    issuing("PENDING");
    const a = await paid("INSURANCE", { supplierRef: "TJS902", invoiceNo: `LF-C-${Date.now()}` });
    const b = await paid("INSURANCE", { supplierRef: "INSABC", invoiceNo: `LF-D-${Date.now()}` });
    await recheckPendingBookings();
    expect((await read(a.id)).status).toBe("PENDING_PAYMENT");
    expect((await read(b.id)).status).toBe("PENDING_PAYMENT");
    expect(calls.some((c) => c.includes("INSABC"))).toBe(false);
  });
});

describe("what is paid for online", () => {
  it("is everything, until staff switch something off", async () => {
    for (const p of ["FLIGHT", "HOTEL", "CAB", "INSURANCE"]) expect(await offlineReason(p)).toBeNull();
  });
  it("takes no payment for a product that is switched off, and leaves the others alone", async () => {
    await db.setting.create({ data: { key: saleKey("HOTEL"), value: "request" } });
    expect(await offlineReason("HOTEL")).toBe("SWITCHED_OFF");
    expect(await offlineReason("FLIGHT")).toBeNull();
    const b = await make("HOTEL");
    await expect(startCheckout(b.id, "http://x")).rejects.toMatchObject({ code: "REQUEST_ONLY" });
    expect(await db.payment.count({ where: { bookingId: b.id } })).toBe(0);
    const c = await db.company.create({ data: { name: "LF", contactEmail: "lf@p.test", status: "ACTIVE", billingMode: "WALLET", walletBalance: 5000 } });
    const own = await make("HOTEL", { companyId: c.id, channel: "CORPORATE" });
    await expect(chargeCompany(own.id)).rejects.toMatchObject({ code: "REQUEST_ONLY" });
    expect((await db.company.findUniqueOrThrow({ where: { id: c.id } })).walletBalance).toBe(5000);
  });
  it("never charges for a cab or policy that couldn't be booked without a wallet user", async () => {
    env({ ...TJ, TRIPJACK_PAY_USER_ID: "", TRIPJACK_CABS_AGENT_ID: "" });
    for (const p of ["CAB", "INSURANCE"]) {
      const b = await make(p);
      await expect(startCheckout(b.id, "http://x")).rejects.toMatchObject({ code: "REQUEST_ONLY" });
      expect(await db.payment.count({ where: { bookingId: b.id } })).toBe(0);
    }
    expect(await offlineReason("FLIGHT")).toBeNull();
    env({ TRIPJACK_PAY_USER_ID: "42" });
    expect(await offlineReason("CAB")).toBeNull();
  });
  it("still books a trip that was paid for just before the switch", async () => {
    env(TJ);
    supplier(() => reply({ status: { success: true }, order: { status: "SUCCESS" } }));
    const b = await paid("HOTEL");
    await db.setting.create({ data: { key: saleKey("HOTEL"), value: "request" } });
    await fulfill(b.id);
    expect((await read(b.id)).status).toBe("CONFIRMED");
  });
  it("saves a request with the trip it is about", async () => {
    const contact = { name: "Asha Rao", phone: "9876543210", email: `req${Date.now()}@example.com`, consent: "on" };
    const r = await createEnquiry({ kind: "BOOKING", ...contact, bookingId: "b1", bookingRef: "MT1", product: "HOTEL", trip: "Aqua Wave", dates: "2 nights", price: 4208 }, {});
    expect(r).toMatchObject({ ok: true, kind: "BOOKING", ref: expect.stringMatching(/^MB/) });
    expect(await db.enquiry.findFirstOrThrow({ where: { email: contact.email } })).toMatchObject({ kind: "BOOKING", summary: "Aqua Wave · 2 nights · ₹4,208" });
  });
});

describe("GSTIN", () => {
  it("accepts real numbers and refuses made-up ones", () => {
    for (const g of ["27AAPFU0939F1ZV", " 29aagcb7383j1z4 "]) expect(validGstin(g)).toBe(true);
    for (const g of ["123456789012345", "27AAPFU0939F1ZW", "27AAPFU0939F1Z", "00AAPFU0939F1ZV", "72AAPFU0939F1ZV", ""]) expect(validGstin(g)).toBe(false);
  });
});

describe("fares", () => {
  const show = (f: Partial<VFare>) => renderToStaticMarkup(createElement(FareFacts, { fare: { id: "1", fareType: "Published", price: 5892, refundable: true, cabinBaggage: "7 kg", checkinBaggage: "15 kg", ...f } }));
  it("never claims a ₹0 fee the airline didn't give", () => {
    expect(show({})).toContain("airline charges apply");
    expect(show({})).not.toContain("₹0");
    expect(show({ cancelFee: 0 })).toContain("Free cancellation");
    expect(show({ cancelFee: 3500 })).toContain("Cancellation fee ₹3,500");
    expect(show({ refundable: false })).toContain("Non-refundable");
  });

  const fare = (id: string, total: number, over: Partial<FareOption> = {}) => ({ id, fareType: "Published", cabin: "ECONOMY", total, base: 1, taxes: 1, perAdult: total, refundable: true, cabinBaggage: "7 kg", checkinBaggage: "15 kg", ...over }) as FareOption;
  const flight = (id: string, no: string, fares: FareOption[], depart = "2027-01-07T06:00") => ({ id, segments: [{ flightNo: no, from: "DEL", to: "BOM", depart, arrive: "2027-01-07T08:10" }], stops: 0, durationMin: 130, isLcc: true, fares }) as unknown as FlightOption;
  it("shows a flight once, with each different fare at its lowest price", () => {
    const out = mergeSameFlights([
      flight("O0", "IX 1465", [fare("a", 6021), fare("flex", 7000, { fareType: "Flexi" })]),
      flight("O1", "IX 1465", [fare("b", 5843), fare("bag", 6100, { checkinBaggage: "25 kg" })]),
      flight("O2", "IX 7040", [fare("c", 5843)]),
      flight("O3", "IX 1465", [fare("d", 5000)], "2027-01-07T18:00"),
    ]);
    expect(out.map((o) => [o.id, o.fares.map((f) => f.id)])).toEqual([["O0", ["b", "bag", "flex"]], ["O2", ["c"]], ["O3", ["d"]]]);
  });
  it("keeps every special return fare, which only goes with its own partner", () => {
    const sr = { fareType: "Special Return" };
    expect(mergeSameFlights([flight("O0", "6E 1", [fare("a", 1, sr), fare("b", 2, sr)])])[0].fares).toHaveLength(2);
  });
  it("writes baggage in kilos without guessing at pieces", () => {
    expect(["15Kilograms", "15 KG", "20", "5", "1", "2 Piece", "15 kg (1 bag)", undefined].map(tidyBaggage)).toEqual(["15 kg", "15 kg", "20 kg", "5 kg", "1", "2 Piece", "15 kg (1 bag)", undefined]);
  });
});

describe("the e-ticket", () => {
  const seg = (flightNo: string) => ({ id: "1", airline: "6E", flightNo, from: "HYD", to: "BOM", depart: "2027-01-07T06:00" }) as FlightSegment;
  it("prints the airline code once, whichever way the number was saved", () => {
    for (const n of ["6E 2134", "6E2134", "2134"]) expect(flightLabel(seg(n))).toBe("6E 2134");
  });
  it("still makes the barcode when the number carries the code", () => {
    const code = (n: string) => barcodeText({ firstName: "Asha", lastName: "Rao" }, [{ seg: seg(n) }], "ABC123", "ECONOMY");
    expect(code("6E 2134")).toMatch(/HYDBOM6E 2134 /);
    expect(code("6E 2134")).toBe(code("2134"));
  });
});

describe("small things people notice", () => {
  it("never shows a country or state as the neighbourhood", () => {
    expect(areaOf("12 Beach Rd, Baga, Goa, India", "Baga")).toBe("Baga");
    expect(areaOf("House 7, India, 403512, x", "Morjim")).toBe("Morjim");
    expect(areaOf("A, GA, 403, IN", "Chapora")).toBe("Chapora");
    expect(areaOf("1 Rd, Banjara Hills, Hyderabad, India", "Hyderabad")).toBe("Banjara Hills");
    expect(areaOf("", "Panaji")).toBe("Panaji");
  });
  it("leaves odd supplier amenities out", () => {
    expect(splitAmenities(["Pool", "Food And Water Bowls", "Braille Or Raised Signage", "Proposal/Romance Packages", "Parking"]).offered).toEqual(["Pool", "Parking"]);
  });
  it("names every field for screen readers", () => {
    const html = (child: React.ReactNode) => renderToStaticMarkup(createElement(Field, { label: "Email", error: "Enter it", children: child }));
    for (const h of [html(createElement(Input, { name: "e" })), html(createElement(Select, { name: "e" })), html(createElement("div", null, createElement("span", null, "+91"), createElement(Input, { name: "e" })))]) {
      const id = /<label for="([^"]+)"/.exec(h)?.[1];
      expect(id).toBeTruthy();
      expect(h).toMatch(new RegExp(`<(input|select)[^>]* id="${id}"`));
      expect(h).toContain(`aria-describedby="${id}-note"`);
    }
  });
});
