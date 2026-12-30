import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tripjackFlights } from "@/lib/providers/tripjack/flights";
import { duplicateOf, type BookRequest } from "@/lib/providers/types";

// TripJack refuses a second booking for the same traveller on the same flight and names the first one.
const OWN = "TJS103103694099";
const OTHER = "TJS103103694004";
const req = { supplierRef: OWN, amount: 2239, travellers: [{ type: "ADULT", title: "Mr", firstName: "Ravi", lastName: "Kumar", gender: "M" }], contact: { name: "Ravi", email: "ravi@example.com", phone: "9876543210" } } as BookRequest;
let asked: string[];
const answer = (duplicate: string, status: string) =>
  vi.stubGlobal("fetch", async (url: string) => {
    asked.push(new URL(url).pathname);
    return url.endsWith("/air/book")
      ? new Response(JSON.stringify({ status: { success: false, httpStatus: 400 }, errors: [{ errCode: "2502", message: `Duplicate Booking. This is a duplicate booking of ${duplicate}` }] }), { status: 400 })
      : new Response(JSON.stringify({ status: { success: true }, order: { status }, itemInfos: { AIR: { travellerInfos: [{ pnrDetails: { "DEL-BOM": "ABC123" } }] } } }));
  });

beforeEach(() => {
  asked = [];
  vi.stubEnv("TRIPJACK_API_KEY", "test");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("a booking TripJack calls a duplicate", () => {
  it("fails when it duplicates another booking", async () => {
    answer(OTHER, "SUCCESS");
    await expect(tripjackFlights.book(req)).rejects.toThrow(/duplicate booking of TJS103103694004/);
    expect(asked).toEqual(["/oms/v1/air/book"]);
  });

  it("is confirmed, not refunded, when TripJack already holds this very booking", async () => {
    answer(OWN, "SUCCESS");
    expect(await tripjackFlights.book(req)).toMatchObject({ ok: true, status: "CONFIRMED", pnr: "ABC123", supplierRef: OWN });
  });

  it("still fails when TripJack says this very booking failed", async () => {
    answer(OWN, "FAILED");
    expect(await tripjackFlights.book(req)).toMatchObject({ ok: false, status: "FAILED" });
  });

  it("reads the other reference only from a duplicate message", () => {
    expect(duplicateOf(`Duplicate Booking. This is a duplicate booking of ${OTHER}`)).toBe(OTHER);
    expect(duplicateOf(`Booking ${OTHER} failed`)).toBeNull();
    expect(duplicateOf(null)).toBeNull();
  });
});
