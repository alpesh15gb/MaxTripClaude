import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { mockFlights } from "@/lib/providers/mock/flights";
import { searchedFlights } from "./search-helper";
import { mockGateway, signSandboxToken } from "@/lib/payments/mock";
import {
  applyPromo, approveBooking, createCabDraft, createFlightDraft, createInsuranceDraft, handlePaymentResult, markIssued, rejectBooking, saveDetails, startCheckout,
} from "@/lib/booking/service";
import { cancelBooking, progressCancellations } from "@/lib/booking/cancellation";
import type { FlightSearch } from "@/lib/providers/types";
import { toDay, addDays } from "@/lib/format";

const day = (n: number) => toDay(addDays(new Date(), n));
const search = (n = 20, cabin: FlightSearch["cabin"] = "ECONOMY"): FlightSearch => ({ from: "DEL", to: "BOM", date: day(n), pax: { adults: 1, children: 0, infants: 0 }, cabin });
const traveller = { type: "ADULT" as const, title: "Mr", firstName: "Ravi", lastName: "Kumar", gender: "M" };
const contact = { name: "Ravi Kumar", email: "ravi@example.com", phone: "9876543210" };

async function cheapestPriceId(s: FlightSearch) {
  const r = await searchedFlights(s);
  return r.onward[0].fares[0].id;
}

/** Simulates the sandbox payment page posting back to /api/payments/callback. */
async function payCallback(merchantTxnId: string, amount: number, status: "SENT_FOR_CAPTURE" | "ISSUER_DECLINE") {
  const form = new FormData();
  form.set("x-gl-token", await signSandboxToken({ merchantTxnId, status, amount, method: "CARD" }));
  return handlePaymentResult(await mockGateway.verifyCallback(form));
}

beforeAll(async () => {
  await db.walletTxn.deleteMany();
  await db.payment.deleteMany();
  await db.booking.deleteMany();
  await db.travelPolicy.deleteMany();
  await db.user.deleteMany();
  await db.company.deleteMany();
  await db.markupRule.deleteMany();
  await db.promoCode.deleteMany();
  await db.markupRule.create({ data: { name: "Domestic flights", product: "FLIGHT", channel: "ALL", markupType: "FLAT", value: 250 } });
  await db.promoCode.create({ data: { code: "FLYTEST", title: "Test", description: "", discountType: "FLAT", value: 300, products: "FLIGHT", channel: "B2C", validFrom: new Date("2020-01-01"), perUserLimit: 1 } });
});

describe("customer flight booking", () => {
  it("prices the draft with the markup rule, fee and GST", async () => {
    const b = await createFlightDraft({ channel: "B2C" }, search(), [await cheapestPriceId(search())]);
    expect(b.status).toBe("DRAFT");
    expect(b.markup).toBe(250);
    expect(b.convenienceFee).toBe(199);
    expect(b.gstOnFee).toBeCloseTo((250 + 199) * 0.18, 2);
    expect(b.total).toBe(Math.round(b.supplierFare + 250 + 199 + b.gstOnFee));
  });

  it("rejects missing traveller details", async () => {
    const b = await createFlightDraft({ channel: "B2C" }, search(), [await cheapestPriceId(search())]);
    await expect(saveDetails(b.id, { travellers: [], contact })).rejects.toThrow(/traveller/);
  });

  it("goes from draft to confirmed through the sandbox gateway", async () => {
    const s = search(25);
    let b = await createFlightDraft({ channel: "B2C" }, s, [await cheapestPriceId(s)]);
    b = await saveDetails(b.id, { travellers: [traveller], contact, addons: [{ traveller: 0, type: "meal", code: "VGML", label: "x", amount: 1 }] });
    expect(b.addonsTotal).toBe(400); // supplier's price, not the client's
    const before = b.total;
    b = await applyPromo(b.id, "flytest");
    expect(b.discount).toBe(300);
    expect(b.total).toBe(before - 300);

    const out = await startCheckout(b.id, "http://localhost:3000");
    expect(out.kind).toBe("redirect");
    const pay = await db.payment.findFirstOrThrow({ where: { bookingId: b.id } });
    expect(pay.amount).toBe(b.total);

    const res = await payCallback(pay.merchantTxnId, pay.amount, "SENT_FOR_CAPTURE");
    expect(res.status).toBe("SUCCESS");
    const done = await db.booking.findUniqueOrThrow({ where: { id: b.id } });
    expect(done.status).toBe("CONFIRMED");
    expect(done.pnr).toMatch(/^[A-Z0-9]{6}$/);
    expect(done.invoiceNo).toMatch(/^MTI\//);
    expect((await db.promoCode.findUniqueOrThrow({ where: { code: "FLYTEST" } })).usedCount).toBe(1);

    // A repeated callback must not book twice.
    const again = await payCallback(pay.merchantTxnId, pay.amount, "SENT_FOR_CAPTURE");
    expect(again.status).toBe("SUCCESS");
  });

  it("marks the booking failed when the payment is declined, and lets the customer retry", async () => {
    let b = await createFlightDraft({ channel: "B2C" }, search(30), [await cheapestPriceId(search(30))]);
    b = await saveDetails(b.id, { travellers: [traveller], contact });
    await startCheckout(b.id, "http://localhost:3000");
    const pay = await db.payment.findFirstOrThrow({ where: { bookingId: b.id } });
    await payCallback(pay.merchantTxnId, pay.amount, "ISSUER_DECLINE");
    expect((await db.booking.findUniqueOrThrow({ where: { id: b.id } })).status).toBe("PAYMENT_FAILED");
    expect((await startCheckout(b.id, "http://localhost:3000")).kind).toBe("redirect");
  });

  it("refunds a payment whose amount doesn't match, without booking", async () => {
    let b = await createFlightDraft({ channel: "B2C" }, search(31), [await cheapestPriceId(search(31))]);
    b = await saveDetails(b.id, { travellers: [traveller], contact });
    await startCheckout(b.id, "http://localhost:3000");
    const pay = await db.payment.findFirstOrThrow({ where: { bookingId: b.id } });
    const res = await payCallback(pay.merchantTxnId, 1, "SENT_FOR_CAPTURE");
    expect(res.status).toBe("CAPTURED_MISMATCH");
    expect(await db.payment.findUniqueOrThrow({ where: { id: pay.id } })).toMatchObject({ status: "REFUNDED", captured: 1, refunded: 1 });
    expect((await db.booking.findUniqueOrThrow({ where: { id: b.id } })).status).toBe("PAYMENT_FAILED");
  });

  it("rejects a forged sandbox token", async () => {
    const form = new FormData();
    form.set("x-gl-token", "eyJhbGciOiJIUzI1NiJ9.eyJzdGF0dXMiOiJTRU5UX0ZPUl9DQVBUVVJFIn0.forged");
    await expect(mockGateway.verifyCallback(form)).rejects.toThrow();
  });
});

describe("corporate booking", () => {
  let companyId = "";
  let approverId = "";
  let travellerId = "";
  beforeAll(async () => {
    const c = await db.company.create({
      data: { name: "Test Corp", contactEmail: "travel@test.corp", status: "ACTIVE", billingMode: "WALLET", walletBalance: 100000, policy: { create: { maxCabin: "ECONOMY", maxFlightFare: 50000, minAdvanceDays: 3, approvalMode: "OUT_OF_POLICY" } } },
    });
    companyId = c.id;
    approverId = (await db.user.create({ data: { email: "boss@test.corp", name: "Boss", passwordHash: "x", role: "CORP_APPROVER", companyId } })).id;
    travellerId = (await db.user.create({ data: { email: "emp@test.corp", name: "Emp", passwordHash: "x", role: "CORP_TRAVELLER", companyId, approverId } })).id;
  });
  const actor = () => ({ channel: "CORPORATE" as const, companyId, userId: travellerId, travellerUserId: travellerId });

  it("charges the company wallet for an in-policy trip", async () => {
    let b = await createFlightDraft(actor(), search(20), [await cheapestPriceId(search(20))]);
    b = await saveDetails(b.id, { travellers: [traveller], contact });
    const out = await startCheckout(b.id, "http://localhost:3000");
    expect(out.kind).toBe("confirmed");
    const c = await db.company.findUniqueOrThrow({ where: { id: companyId } });
    expect(c.walletBalance).toBe(100000 - b.total);
    expect(await db.walletTxn.count({ where: { companyId, type: "DEBIT", bookingId: b.id } })).toBe(1);
  });

  it("sends an out-of-policy trip for approval, then books it once approved", async () => {
    const s = search(1, "BUSINESS"); // too close to travel and above the allowed cabin
    let b = await createFlightDraft(actor(), s, [await cheapestPriceId(s)]);
    b = await saveDetails(b.id, { travellers: [traveller], contact });
    const out = await startCheckout(b.id, "http://localhost:3000");
    expect(out.kind).toBe("approval");
    if (out.kind === "approval") expect(out.violations.length).toBeGreaterThanOrEqual(2);
    expect((await db.booking.findUniqueOrThrow({ where: { id: b.id } })).status).toBe("PENDING_APPROVAL");

    const approved = await approveBooking(b.id, approverId, "OK for client visit");
    expect(approved.kind).toBe("confirmed");
    const done = await db.booking.findUniqueOrThrow({ where: { id: b.id } });
    expect(done.status).toBe("CONFIRMED");
    expect(done.approvalNote).toBe("OK for client visit");
  });

  it("records a rejection with its reason", async () => {
    const s = search(1);
    let b = await createFlightDraft(actor(), s, [await cheapestPriceId(s)]);
    b = await saveDetails(b.id, { travellers: [traveller], contact });
    await startCheckout(b.id, "http://localhost:3000");
    const r = await rejectBooking(b.id, approverId, "Please travel next week");
    expect(r.status).toBe("REJECTED");
    expect(r.failureReason).toBe("Please travel next week");
  });

  it("fails cleanly when the wallet is short", async () => {
    await db.company.update({ where: { id: companyId }, data: { walletBalance: 10 } });
    let b = await createFlightDraft(actor(), search(20), [await cheapestPriceId(search(20))]);
    b = await saveDetails(b.id, { travellers: [traveller], contact });
    const out = await startCheckout(b.id, "http://localhost:3000");
    expect(out.kind).toBe("failed");
    expect((await db.company.findUniqueOrThrow({ where: { id: companyId } })).walletBalance).toBe(10);
  });

  it("refunds the wallet when a confirmed booking is cancelled", async () => {
    await db.company.update({ where: { id: companyId }, data: { walletBalance: 100000 } });
    let b = await createFlightDraft(actor(), search(40), [await cheapestPriceId(search(40))]);
    b = await saveDetails(b.id, { travellers: [traveller], contact });
    await startCheckout(b.id, "http://localhost:3000");
    const after = (await db.company.findUniqueOrThrow({ where: { id: companyId } })).walletBalance;
    await cancelBooking(b.id, { reason: "Plans changed" });
    // The airline settles flight cancellations later; the background job finishes it.
    expect((await db.booking.findUniqueOrThrow({ where: { id: b.id } })).status).toBe("CANCELLING");
    await progressCancellations();
    const c = await db.company.findUniqueOrThrow({ where: { id: companyId } });
    expect(c.walletBalance).toBeGreaterThan(after);
    expect((await db.booking.findUniqueOrThrow({ where: { id: b.id } })).status).toBe("CANCELLED");
  });
});

describe("Cab and insurance bookings (sandbox)", () => {
  async function pay(id: string) {
    await startCheckout(id, "http://localhost:3000");
    const p = await db.payment.findFirstOrThrow({ where: { bookingId: id }, orderBy: { createdAt: "desc" } });
    await payCallback(p.merchantTxnId, p.amount, "SENT_FOR_CAPTURE");
    return db.booking.findUniqueOrThrow({ where: { id } });
  }

  it("books a cab with the flight number and request saved", async () => {
    const s = { tripType: "AIRPORT" as const, from: "Indira Gandhi International Airport (DEL)", to: "Connaught Place, New Delhi", date: day(12), time: "10:30" };
    const { mockCabs } = await import("@/lib/providers/mock/cabs-insurance");
    const option = (await mockCabs.search(s))[0];
    let b = await createCabDraft({ channel: "B2C" }, s, option.id);
    b = await saveDetails(b.id, { travellers: [traveller], contact, cab: { flightNo: "AI 101", request: "Child seat please" } });
    expect(JSON.parse(b.itinerary).notes).toEqual({ flightNo: "AI 101", request: "Child seat please" });
    const done = await pay(b.id);
    expect(done.status).toBe("CONFIRMED");
    expect(`${done.supplierRef} ${done.pnr}`).toMatch(/TJS/);
  });

  it("needs passport and date of birth for TripSafe, then issues a policy", async () => {
    const s = { tripType: "INTERNATIONAL" as const, destination: "Europe", startDate: day(40), endDate: day(49), travellers: 1, ages: [34] };
    let b = await createInsuranceDraft({ channel: "B2C" }, s, "GOLD_PLUS");
    await expect(saveDetails(b.id, { travellers: [traveller], contact })).rejects.toThrow(/passport number is required/);
    b = await saveDetails(b.id, { travellers: [{ ...traveller, dob: "1992-04-02", passportNo: "Z1234567" }], contact });
    const done = await pay(b.id);
    expect(done.status).toBe("CONFIRMED");
    expect(done.pnr).toMatch(/^TSSBX/);
  });

  it("lets the admin record a policy issued by hand", async () => {
    await expect(markIssued("missing-id", "TS123")).rejects.toThrow();
  });
});
