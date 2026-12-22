import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { SupplierError } from "@/lib/providers/types";
import { mockFlights } from "@/lib/providers/mock/flights";
import { searchedFlights } from "./search-helper";
import { mockGateway, signSandboxToken } from "@/lib/payments/mock";
import { createFlightDraft, handlePaymentResult, saveDetails, startCheckout } from "@/lib/booking/service";
import { cancelBooking, progressCancellations } from "@/lib/booking/cancellation";
import { coverOffers, coverSearchFor, defaultAges } from "@/lib/booking/flight-cover";
import { tripsafe } from "@/lib/providers/tripsafe";
import { clearSearchCache } from "@/lib/search-cache";
import type { Itinerary } from "@/lib/booking/types";
import type { FlightSearch } from "@/lib/providers/types";
import { addDays, safeJson, toDay } from "@/lib/format";

const day = (n: number) => toDay(addDays(new Date(), n));
const intl = (n = 30): FlightSearch => ({ from: "DEL", to: "DXB", date: day(n), returnDate: day(n + 6), pax: { adults: 2, children: 0, infants: 0 }, cabin: "ECONOMY" });
const contact = { name: "Asha Rao", email: "asha@example.com", phone: "9876543210" };
const travellers = [
  { type: "ADULT" as const, title: "Ms", firstName: "Asha", lastName: "Rao", gender: "F", dob: "1990-04-02", passportNo: "Z1234567", passportExpiry: "2032-01-01", nationality: "IN" },
  { type: "ADULT" as const, title: "Mr", firstName: "Vikram", lastName: "Rao", gender: "M", dob: "1988-09-12", passportNo: "Z7654321", passportExpiry: "2032-01-01", nationality: "IN" },
];

async function draft(s: FlightSearch) {
  const r = await searchedFlights(s);
  const ids = [r.onward[0].fares[0].id, ...(r.return[0] ? [r.return[0].fares[0].id] : [])];
  return createFlightDraft({ channel: "B2C" }, s, ids);
}
async function pay(bookingId: string) {
  const out = await startCheckout(bookingId, "http://localhost:3000");
  expect(out.kind).toBe("redirect");
  const p = await db.payment.findFirstOrThrow({ where: { bookingId }, orderBy: { createdAt: "desc" } });
  const form = new FormData();
  form.set("x-gl-token", await signSandboxToken({ merchantTxnId: p.merchantTxnId, status: "SENT_FOR_CAPTURE", amount: p.amount, method: "CARD" }));
  await handlePaymentResult(await mockGateway.verifyCallback(form));
  return p;
}

beforeAll(async () => {
  await db.payment.deleteMany();
  await db.booking.deleteMany();
  await db.markupRule.deleteMany();
});
afterEach(() => {
  vi.restoreAllMocks();
  clearSearchCache();
});

describe("TripSafe cover with a flight", () => {
  it("works out the insurance trip from the flight", async () => {
    const b = await draft(intl());
    const it = safeJson<Itinerary>(b.itinerary, null as never) as Extract<Itinerary, { kind: "FLIGHT" }>;
    const s = coverSearchFor(it, defaultAges(it))!;
    expect(s).toMatchObject({ tripType: "INTERNATIONAL", destination: "UAE", startDate: intl().date, endDate: intl().returnDate, travellers: 2, ages: [30, 30] });
    const offers = await coverOffers(it, "B2C");
    expect(offers!.offers.length).toBeGreaterThan(0);
    expect(offers!.offers.filter((o) => o.recommended)).toHaveLength(1);
  });

  it("adds the plan to the total, issues it after the ticket and shows it on the booking", async () => {
    let b = await draft(intl(31));
    const it = safeJson<Itinerary>(b.itinerary, null as never) as Extract<Itinerary, { kind: "FLIGHT" }>;
    const offer = (await coverOffers(it, "B2C"))!.offers[0];
    const without = b.total;
    // Real ages (36 and 38) may price differently from the default 30: the shopper is told first.
    try {
      b = await saveDetails(b.id, { travellers, contact, cover: { planId: offer.id, shownPrice: offer.price } });
    } catch (e) {
      expect((e as Error).message).toMatch(/costs/);
      b = await db.booking.findUniqueOrThrow({ where: { id: b.id } });
    }
    expect(b.insuranceTotal).toBeGreaterThan(0);
    expect(b.total).toBe(Math.round(without + b.insuranceTotal));
    const p = await pay(b.id);
    expect(p.amount).toBe(b.total);
    const done = await db.booking.findUniqueOrThrow({ where: { id: b.id } });
    expect(done.status).toBe("CONFIRMED");
    const cover = JSON.parse(done.insurance!);
    expect(cover.status).toBe("ISSUED");
    expect(cover.policies).toMatch(/^TSSBX/);
  });

  it("needs dates of birth and passports when cover is picked", async () => {
    const b = await draft(intl(32));
    const it = safeJson<Itinerary>(b.itinerary, null as never) as Extract<Itinerary, { kind: "FLIGHT" }>;
    const offer = (await coverOffers(it, "B2C"))!.offers[0];
    const bare = travellers.map(({ dob: _d, passportNo: _p, ...t }) => t);
    await expect(saveDetails(b.id, { travellers: bare, contact, cover: { planId: offer.id } })).rejects.toThrow(/date of birth is needed for the travel insurance/);
  });

  it("keeps the flight and refunds only the insurance when the policy can't be issued", async () => {
    let b = await draft(intl(33));
    const it = safeJson<Itinerary>(b.itinerary, null as never) as Extract<Itinerary, { kind: "FLIGHT" }>;
    const offer = (await coverOffers(it, "B2C"))!.offers[0];
    try {
      b = await saveDetails(b.id, { travellers, contact, cover: { planId: offer.id, shownPrice: offer.price } });
    } catch {
      b = await db.booking.findUniqueOrThrow({ where: { id: b.id } });
    }
    vi.spyOn(tripsafe, "book").mockRejectedValue(new SupplierError("Plan not available", "PLAN_UNAVAILABLE"));
    const refund = vi.spyOn(mockGateway, "refund");
    await pay(b.id);
    const done = await db.booking.findUniqueOrThrow({ where: { id: b.id }, include: { payments: true } });
    expect(done.status).toBe("CONFIRMED");
    const cover = JSON.parse(done.insurance!);
    expect(cover.status).toBe("FAILED");
    expect(cover.refunded).toBe(b.insuranceTotal);
    expect(refund).toHaveBeenCalledWith(expect.any(String), b.insuranceTotal);
    expect(done.payments.find((x) => x.status === "SUCCESS")).toBeTruthy(); // the flight is still paid

    // Cancelling the flight later refunds the flight part only.
    refund.mockClear();
    await cancelBooking(b.id);
    await progressCancellations();
    const closed = await db.booking.findUniqueOrThrow({ where: { id: b.id } });
    expect(closed.status).toBe("CANCELLED");
    const amt = (refund.mock.calls[0]?.[1] as number | undefined) ?? 0;
    expect(amt).toBeLessThanOrEqual(b.total - b.insuranceTotal - b.convenienceFee - b.gstOnFee);
    // The insurance refunded earlier isn't counted as kept, and isn't refunded twice.
    expect(JSON.parse(closed.cancellation!).quote.insuranceKept).toBe(0);
  });

  it("charges nothing extra when cover isn't picked", async () => {
    let b = await draft(intl(34));
    const before = b.total;
    b = await saveDetails(b.id, { travellers, contact, cover: null });
    expect(b.insuranceTotal).toBe(0);
    expect(b.insurance).toBeNull();
    expect(b.total).toBe(before);
  });
});

describe("insurance trip from TripJack's airport countries", () => {
  const seg = (from: string, to: string, fc: string, tc: string, id = "O1") => ({ id, airline: "6E", airlineName: "IndiGo", flightNo: "6E 1", from, fromCity: from, to, toCity: to, fromCountry: fc, toCountry: tc, depart: `${day(40)}T06:00`, arrive: `${day(40)}T09:00`, durationMin: 180 });
  const trip = (segments: ReturnType<typeof seg>[], from: string, to: string) =>
    ({ kind: "FLIGHT", search: { from, to, date: day(40), pax: { adults: 1, children: 0, infants: 0 }, cabin: "ECONOMY" }, option: { segments } }) as unknown as Extract<Itinerary, { kind: "FLIGHT" }>;

  it("treats an Indian airport we don't list as domestic", () => {
    expect(coverSearchFor(trip([seg("HYD", "IXZ", "IN", "IN")], "HYD", "IXZ"), [30])?.tripType).toBe("DOMESTIC");
  });
  it("names the country visited, not the stopover", () => {
    const s = coverSearchFor(trip([seg("HYD", "DOH", "IN", "QA"), seg("DOH", "MXP", "QA", "IT")], "HYD", "MXP"), [30]);
    expect(s).toMatchObject({ tripType: "INTERNATIONAL", destination: "Italy" });
  });
  it("uses the origin country for a trip back to India", () => {
    expect(coverSearchFor(trip([seg("SIN", "MAA", "SG", "IN")], "SIN", "MAA"), [30])?.destination).toBe("Singapore");
  });
});
