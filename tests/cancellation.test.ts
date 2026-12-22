import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { mockFlights } from "@/lib/providers/mock/flights";
import { searchedFlights } from "./search-helper";
import { mockGateway, signSandboxToken } from "@/lib/payments/mock";
import { createFlightDraft, handlePaymentResult, recheckPendingBookings, saveDetails, startCheckout } from "@/lib/booking/service";
import { cancelBooking, customerRefund, progressCancellations, quoteCancellation } from "@/lib/booking/cancellation";
import { refundMoney } from "@/lib/booking/refunds";
import { hotelPenaltyAt } from "@/lib/providers/penalties";
import { sumAmendment } from "@/lib/providers/tripjack/flights";
import { SupplierError, type FlightSearch } from "@/lib/providers/types";
import { addDays, toDay } from "@/lib/format";

const day = (n: number) => toDay(addDays(new Date(), n));
const search = (n: number): FlightSearch => ({ from: "DEL", to: "BLR", date: day(n), pax: { adults: 1, children: 0, infants: 0 }, cabin: "ECONOMY" });
const traveller = { type: "ADULT" as const, title: "Ms", firstName: "Asha", lastName: "Rao", gender: "F" };
const contact = { name: "Asha Rao", email: "asha@example.com", phone: "9876543210" };

async function paidFlight(n: number, refundable = true) {
  const s = search(n);
  const r = await searchedFlights(s);
  const fare = r.onward.flatMap((o) => o.fares).find((f) => f.refundable === refundable && (f.cancelFee ?? 0) > 0) ?? r.onward[0].fares[0];
  let b = await createFlightDraft({ channel: "B2C" }, s, [fare.id]);
  b = await saveDetails(b.id, { travellers: [traveller], contact });
  await startCheckout(b.id, "http://localhost:3000");
  const p = await db.payment.findFirstOrThrow({ where: { bookingId: b.id }, orderBy: { createdAt: "desc" } });
  const form = new FormData();
  form.set("x-gl-token", await signSandboxToken({ merchantTxnId: p.merchantTxnId, status: "SENT_FOR_CAPTURE", amount: p.amount, method: "CARD" }));
  await handlePaymentResult(await mockGateway.verifyCallback(form));
  return db.booking.findUniqueOrThrow({ where: { id: b.id }, include: { payments: true } });
}

beforeAll(async () => {
  await db.walletTxn.deleteMany();
  await db.payment.deleteMany();
  await db.booking.deleteMany();
  await db.markupRule.deleteMany();
});
afterEach(() => vi.restoreAllMocks());

describe("refund amounts", () => {
  const base = { total: 10000, convenienceFee: 199, gstOnFee: 36, insuranceTotal: 0, supplierFare: 9500, addonsTotal: 0, insurance: null };

  it("keeps the supplier's charges and the booking fee, and refunds the rest", () => {
    const r = customerRefund(base, 10000, { charges: 3000 }, 0);
    expect(r.supplierCharges).toBe(3000);
    expect(r.refund).toBe(10000 - 235 - 3000);
  });

  it("uses the supplier's settled refund when there is one", () => {
    expect(customerRefund(base, 10000, { refund: 9500 }, 0).refund).toBe(10000 - 235);
    expect(customerRefund(base, 10000, { refund: 0 }, 0).refund).toBe(500 - 235);
  });

  it("assumes no supplier refund when the charges are unknown", () => {
    expect(customerRefund(base, 10000, {}, 0).supplierCharges).toBe(9500);
  });

  it("takes MaxTravel's own cancellation fee and never refunds more than is held", () => {
    expect(customerRefund(base, 10000, { charges: 0 }, 500).refund).toBe(10000 - 235 - 500);
    expect(customerRefund(base, 4000, { charges: 0 }, 0).refund).toBe(4000);
  });

  it("keeps an issued policy and doesn't count a refunded one twice", () => {
    const issued = { ...base, total: 10800, insuranceTotal: 800, insurance: JSON.stringify({ status: "ISSUED" }) };
    expect(customerRefund(issued, 10800, { charges: 0 }, 0).refund).toBe(10000 - 235);
    const failed = { ...issued, insurance: JSON.stringify({ status: "FAILED", refunded: 800 }) };
    const r = customerRefund(failed, 10000, { charges: 0 }, 0);
    expect(r.insuranceKept).toBe(0);
    expect(r.refund).toBe(10000 - 235);
  });
});

describe("hotel penalty slabs", () => {
  const now = Date.parse("2027-01-10T10:00:00Z");
  const slabs = [
    { to: Date.parse("2027-01-12T00:00:00Z"), amount: 0 },
    { from: Date.parse("2027-01-12T00:00:00Z"), to: Date.parse("2027-01-14T00:00:00Z"), amount: 2500 },
  ];
  it("charges by the slab that covers the cancellation time", () => {
    expect(hotelPenaltyAt(slabs, 9000, now)).toBe(0);
    expect(hotelPenaltyAt(slabs, 9000, Date.parse("2027-01-13T00:00:00Z"))).toBe(2500);
  });
  it("charges everything after the last slab and when the room is non-refundable", () => {
    expect(hotelPenaltyAt(slabs, 9000, Date.parse("2027-01-15T00:00:00Z"))).toBe(9000);
    expect(hotelPenaltyAt([{ amount: Number.MAX_SAFE_INTEGER }], 9000, now)).toBe(9000);
  });
  it("says it doesn't know when no slabs were saved", () => {
    expect(hotelPenaltyAt(undefined, 9000, now)).toBeUndefined();
  });
});

describe("TripJack amendment charges", () => {
  it("multiplies the per-passenger amounts by the passengers of each type", () => {
    const res = { trips: [{ amendmentInfo: { ADULT: { amendmentCharges: 3500, refundAmount: 1500, totalFare: 5000 }, CHILD: { amendmentCharges: 3000, refundAmount: 1000 } } }] };
    expect(sumAmendment(res, { ADULT: 2, CHILD: 1, INFANT: 0 })).toEqual({ refund: 4000, charges: 10000 });
  });
  it("returns nothing usable from an unexpected answer", () => {
    expect(sumAmendment({ foo: 1 }, { ADULT: 1, CHILD: 0, INFANT: 0 })).toEqual({ refund: undefined, charges: undefined });
  });
});

describe("refund records", () => {
  it("sends the exact amount each time and marks the payment refunded only when all of it is back", async () => {
    const b = await paidFlight(41);
    const p = b.payments.find((x) => x.status === "SUCCESS")!;
    const spy = vi.spyOn(mockGateway, "refund");
    await refundMoney(b.id, "part", 500);
    let pay = await db.payment.findUniqueOrThrow({ where: { id: p.id } });
    expect(pay.status).toBe("SUCCESS");
    expect(pay.refunded).toBe(500);
    await refundMoney(b.id, "rest");
    pay = await db.payment.findUniqueOrThrow({ where: { id: p.id } });
    expect(spy.mock.calls.map((c) => c[1])).toEqual([500, p.amount - 500]);
    expect(pay.status).toBe("REFUNDED");
    expect(pay.refunded).toBe(p.amount);
  });

  it("keeps a rejected refund open with the reason instead of marking it refunded", async () => {
    const b = await paidFlight(42);
    vi.spyOn(mockGateway, "refund").mockResolvedValue({ ok: false, raw: { error: "insufficient balance" } });
    const out = await refundMoney(b.id, "test");
    expect(out.failed).toBeGreaterThan(0);
    const pay = await db.payment.findFirstOrThrow({ where: { bookingId: b.id, status: "SUCCESS" } });
    expect(pay.refunded).toBe(0);
    expect(pay.refundError).toMatch(/insufficient balance/);
  });
});

describe("cancelling a flight", () => {
  it("quotes the airline's charges first and refunds only what the airline gives back", async () => {
    const b = await paidFlight(43, true);
    expect(b.status).toBe("CONFIRMED");
    const q = await quoteCancellation(b.id);
    expect(q.supplierCharges).toBeGreaterThan(0);
    expect(q.refund).toBe(Math.round(b.total - b.convenienceFee - b.gstOnFee - q.supplierCharges));
    const spy = vi.spyOn(mockGateway, "refund");
    const after = await cancelBooking(b.id, { reason: "Plans changed", by: "CUSTOMER" });
    expect(after.status).toBe("CANCELLING");
    expect(spy).not.toHaveBeenCalled();
    await progressCancellations();
    expect(spy).toHaveBeenCalledWith(expect.any(String), q.refund);
    const done = await db.booking.findUniqueOrThrow({ where: { id: b.id } });
    expect(done.status).toBe("CANCELLED");
  });

  it("lets staff set the refund after checking TripJack", async () => {
    const b = await paidFlight(44, true);
    const spy = vi.spyOn(mockGateway, "refund");
    await cancelBooking(b.id, { refundOverride: 1234 });
    await progressCancellations();
    expect(spy).toHaveBeenCalledWith(expect.any(String), 1234);
  });

  it("puts a rejected cancellation back to confirmed without refunding", async () => {
    const b = await paidFlight(45, true);
    vi.spyOn(mockFlights, "cancelStatus").mockResolvedValue({ state: "REJECTED", message: "Flight already flown" });
    const spy = vi.spyOn(mockGateway, "refund");
    await cancelBooking(b.id);
    await progressCancellations();
    expect((await db.booking.findUniqueOrThrow({ where: { id: b.id } })).status).toBe("CONFIRMED");
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("a slow supplier answer", () => {
  it("keeps the paid booking waiting instead of refunding it, then confirms it on the next check", async () => {
    vi.spyOn(mockFlights, "book").mockRejectedValueOnce(new SupplierError("TripJack timed out", "TIMEOUT"));
    const spy = vi.spyOn(mockGateway, "refund");
    const b = await paidFlight(46);
    expect(b.status).toBe("PENDING_PAYMENT");
    expect(b.invoiceNo).toBeTruthy();
    expect(spy).not.toHaveBeenCalled();
    const out = await recheckPendingBookings();
    expect(out.confirmed).toBeGreaterThanOrEqual(1);
    expect((await db.booking.findUniqueOrThrow({ where: { id: b.id } })).status).toBe("CONFIRMED");
  });

  it("still refunds at once when the supplier clearly says no", async () => {
    vi.spyOn(mockFlights, "book").mockRejectedValueOnce(new SupplierError("Fare sold out", "FARE_UNAVAILABLE"));
    const spy = vi.spyOn(mockGateway, "refund");
    const b = await paidFlight(47);
    expect(b.status).toBe("FAILED");
    expect(spy).toHaveBeenCalled();
  });
});
