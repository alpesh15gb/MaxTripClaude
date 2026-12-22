import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { POST as webhook } from "@/app/api/payments/webhook/route";
import { db } from "@/lib/db";
import { addDays, toDay } from "@/lib/format";
import { gatewayFor, type CallbackResult } from "@/lib/payments";
import { mockGateway, signSandboxToken } from "@/lib/payments/mock";
import { hmac } from "@/lib/payments/razorpay";
import { mockFlights } from "@/lib/providers/mock/flights";
import { searchedFlights } from "./search-helper";
import { applyPromo, createFlightDraft, handlePaymentResult, recheckPendingBookings, saveDetails, startCheckout, type Actor } from "@/lib/booking/service";
import { cancelBooking } from "@/lib/booking/cancellation";

// Money and bookings must stay in step: one payment books one trip, exactly as it was agreed.
const contact = { name: "Ravi Kumar", email: "ravi@example.com", phone: "9876543210" };
const traveller = { type: "ADULT" as const, title: "Mr", firstName: "Ravi", lastName: "Kumar", gender: "M" };
const s = { from: "DEL", to: "BOM", date: toDay(addDays(new Date(), 22)), pax: { adults: 1, children: 0, infants: 0 }, cabin: "ECONOMY" as const };

async function draft(actor: Actor = { channel: "B2C" }) {
  const id = (await searchedFlights(s)).onward[0].fares[0].id;
  const b = await createFlightDraft(actor, s, [id]);
  return saveDetails(b.id, { travellers: [traveller], contact });
}
async function started() {
  const b = await draft();
  await startCheckout(b.id, "http://x");
  return { b, pay: await latest(b.id) };
}
const latest = (bookingId: string) => db.payment.findFirstOrThrow({ where: { bookingId }, orderBy: { createdAt: "desc" } });
const booking = (id: string) => db.booking.findUniqueOrThrow({ where: { id } });
const payment = (id: string) => db.payment.findUniqueOrThrow({ where: { id } });
const paid = (p: { merchantTxnId: string; amount: number }, over: Partial<CallbackResult> = {}): CallbackResult => ({ provider: "MOCK", merchantTxnId: p.merchantTxnId, gid: `SBX${p.merchantTxnId}`, status: "SUCCESS", amount: p.amount, ...over });

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
beforeAll(async () => {
  await db.promoCode.deleteMany({ where: { code: "SAFEPAY" } });
  await db.promoCode.create({ data: { code: "SAFEPAY", title: "T", description: "", discountType: "FLAT", value: 200, products: "FLIGHT", channel: "ALL", validFrom: new Date("2020-01-01"), perUserLimit: 999 } });
});

describe("a payment and its booking", () => {
  it("uses each sandbox token once", async () => {
    const { pay } = await started();
    const form = new FormData();
    form.set("x-gl-token", await signSandboxToken({ merchantTxnId: pay.merchantTxnId, status: "SENT_FOR_CAPTURE", amount: pay.amount, method: "CARD" }));
    await mockGateway.verifyCallback(form);
    await expect(mockGateway.verifyCallback(form)).rejects.toThrow(/already used/);
  });

  it("books once when the browser and the webhook arrive together", async () => {
    const { b, pay } = await started();
    const book = vi.spyOn(mockFlights, "book");
    await Promise.all([handlePaymentResult(paid(pay)), handlePaymentResult(paid(pay)), handlePaymentResult(paid(pay))]);
    expect(book).toHaveBeenCalledTimes(1);
    expect((await booking(b.id)).status).toBe("CONFIRMED");
  });

  it("refunds a payment for details that were changed after it started, and books nothing", async () => {
    const { b, pay } = await started();
    await saveDetails(b.id, { travellers: [{ ...traveller, firstName: "Someone", lastName: "Else" }], contact });
    expect((await payment(pay.id)).status).toBe("SUPERSEDED");
    const refund = vi.spyOn(mockGateway, "refund");
    expect((await handlePaymentResult(paid(pay))).status).toBe("CAPTURED_MISMATCH");
    expect(refund).toHaveBeenCalledWith(`SBX${pay.merchantTxnId}`, pay.amount);
    expect(await payment(pay.id)).toMatchObject({ status: "REFUNDED", captured: pay.amount, refunded: pay.amount });
    expect(await booking(b.id)).toMatchObject({ status: "PAYMENT_FAILED", pnr: null });
    // The shopper can still pay for the booking as it is now.
    await startCheckout(b.id, "http://x");
    expect((await handlePaymentResult(paid(await latest(b.id)))).status).toBe("SUCCESS");
    expect((await booking(b.id)).status).toBe("CONFIRMED");
  });

  it("refunds a payment for an old total", async () => {
    const { b, pay } = await started();
    await applyPromo(b.id, "SAFEPAY");
    expect((await handlePaymentResult(paid(pay))).status).toBe("CAPTURED_MISMATCH");
    expect((await payment(pay.id)).note).toMatch(/total changed/);
  });

  it("keeps an open payment valid when nothing really changed", async () => {
    const { b, pay } = await started();
    await saveDetails(b.id, { travellers: [traveller], contact });
    expect((await handlePaymentResult(paid(pay))).status).toBe("SUCCESS");
  });

  it("refunds what actually arrived when the amount or currency is wrong", async () => {
    const one = await started();
    const refund = vi.spyOn(mockGateway, "refund");
    await handlePaymentResult(paid(one.pay, { amount: 1 }));
    expect(refund).toHaveBeenCalledWith(expect.any(String), 1);
    const two = await started();
    expect((await handlePaymentResult(paid(two.pay, { currency: "USD" }))).status).toBe("CAPTURED_MISMATCH");
  });

  it("keeps the money marked as held when the refund is refused", async () => {
    const { pay } = await started();
    vi.spyOn(mockGateway, "refund").mockResolvedValue({ ok: false });
    await handlePaymentResult(paid(pay, { amount: 1 }));
    const p = await payment(pay.id);
    expect(p.status).toBe("CAPTURED_MISMATCH");
    expect(p.refundError).toMatch(/did not accept/);
    // Told again about the same payment: nothing changes, nothing is booked.
    expect((await handlePaymentResult(paid(pay))).status).toBe("CAPTURED_MISMATCH");
  });

  it("refunds the second of two payments, and a payment for a cancelled booking", async () => {
    const { b, pay } = await started();
    await startCheckout(b.id, "http://x");
    const second = await latest(b.id);
    await handlePaymentResult(paid(pay));
    expect((await handlePaymentResult(paid(second))).status).toBe("CAPTURED_MISMATCH");
    expect((await booking(b.id)).status).toBe("CONFIRMED");
    expect((await payment(pay.id)).status).toBe("SUCCESS");

    const c = await started();
    await cancelBooking(c.b.id, { reason: "x" });
    expect((await handlePaymentResult(paid(c.pay))).status).toBe("CAPTURED_MISMATCH");
    expect((await booking(c.b.id)).status).toBe("CANCELLED");
  });

  it("ignores a late failure notice, but accepts a payment that succeeds after a failed try", async () => {
    const { b, pay } = await started();
    await handlePaymentResult(paid(pay, { status: "FAILED" }));
    expect((await booking(b.id)).status).toBe("PAYMENT_FAILED");
    expect((await handlePaymentResult(paid(pay))).status).toBe("SUCCESS");
    expect((await handlePaymentResult(paid(pay, { status: "FAILED" }))).status).toBe("SUCCESS");
    expect((await booking(b.id)).status).toBe("CONFIRMED");
  });

  it("only lets the gateway that took a payment settle it", async () => {
    const { pay } = await started();
    await expect(handlePaymentResult(paid(pay, { provider: "RAZORPAY" }))).rejects.toThrow(/can't settle/);
    expect((await payment(pay.id)).status).toBe("INITIATED");
  });

  it("can't be changed or paid again once the money is in", async () => {
    const { b, pay } = await started();
    await db.payment.update({ where: { id: pay.id }, data: { status: "SUCCESS" } });
    await expect(saveDetails(b.id, { travellers: [traveller], contact })).rejects.toThrow(/no longer be changed/);
    await expect(applyPromo(b.id, "SAFEPAY")).rejects.toThrow(/no longer be changed/);
    expect((await startCheckout(b.id, "http://x")).kind).toBe("confirmed");
    expect(await db.payment.count({ where: { bookingId: b.id } })).toBe(1);
  });

  it("tells the desk about a paid booking that never got an answer", async () => {
    const { b, pay } = await started();
    await db.payment.update({ where: { id: pay.id }, data: { status: "SUCCESS" } });
    await db.booking.update({ where: { id: b.id }, data: { updatedAt: new Date(Date.now() - 20 * 60_000) } });
    await recheckPendingBookings();
    expect(await db.alertLog.count({ where: { key: `paid-stuck:${b.id}` } })).toBe(1);
  });
});

describe("company money", () => {
  const company = (data: { billingMode: string; walletBalance?: number; creditLimit?: number }) =>
    db.company.create({ data: { name: "Race Corp", contactEmail: "r@r.test", status: "ACTIVE", ...data, policy: { create: { maxFlightFare: 90000, approvalMode: "NEVER" } } } });
  const at = (companyId: string) => ({ channel: "CORPORATE" as const, companyId });

  it("doesn't spend the same wallet balance twice", async () => {
    const c = await company({ billingMode: "WALLET" });
    const trips = await Promise.all([draft(at(c.id)), draft(at(c.id)), draft(at(c.id))]);
    const total = trips[0].total;
    await db.company.update({ where: { id: c.id }, data: { walletBalance: total + 10 } }); // enough for one
    const out = await Promise.all(trips.map((t) => startCheckout(t.id, "http://x")));
    expect(out.map((o) => o.kind).sort()).toEqual(["confirmed", "failed", "failed"]);
    expect((await db.company.findUniqueOrThrow({ where: { id: c.id } })).walletBalance).toBeCloseTo(10, 2);
    const txns = await db.walletTxn.findMany({ where: { companyId: c.id } });
    expect(txns).toHaveLength(1);
    expect(txns[0].balanceAfter).toBeCloseTo(10, 2);
  });

  it("doesn't go over the credit limit", async () => {
    const c = await company({ billingMode: "CREDIT" });
    const trips = await Promise.all([draft(at(c.id)), draft(at(c.id))]);
    await db.company.update({ where: { id: c.id }, data: { creditLimit: trips[0].total + 10 } });
    const out = await Promise.all(trips.map((t) => startCheckout(t.id, "http://x")));
    expect(out.map((o) => o.kind).sort()).toEqual(["confirmed", "failed"]);
    expect((await db.company.findUniqueOrThrow({ where: { id: c.id } })).creditUsed).toBeCloseTo(trips[0].total, 2);
  });

  it("charges one trip once, however often it is submitted", async () => {
    const c = await company({ billingMode: "WALLET", walletBalance: 900000 });
    const b = await draft(at(c.id));
    await Promise.allSettled([startCheckout(b.id, "http://x"), startCheckout(b.id, "http://x"), startCheckout(b.id, "http://x")]);
    expect(await db.payment.count({ where: { bookingId: b.id, status: "SUCCESS" } })).toBe(1);
    expect((await db.company.findUniqueOrThrow({ where: { id: c.id } })).walletBalance).toBeCloseTo(900000 - b.total, 2);
  });
});

describe("payment webhook answers", () => {
  const send = async (body: unknown, secret = "hook") => {
    const raw = JSON.stringify(body);
    return (await webhook(new Request("http://x/api/payments/webhook", { method: "POST", body: raw, headers: { "x-razorpay-signature": hmac(secret, raw) } }))).status;
  };
  const event = { event: "payment.captured", payload: { payment: { entity: { id: "pay_1", order_id: "order_X1" } } } };
  const live = (answer: () => Response | Promise<Response>) => {
    vi.stubEnv("PAYMENT_MODE", "razorpay");
    vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_key");
    vi.stubEnv("RAZORPAY_KEY_SECRET", "shh");
    vi.stubEnv("RAZORPAY_WEBHOOK_SECRET", "hook");
    const f = vi.fn(answer);
    vi.stubGlobal("fetch", f);
    return f;
  };

  it("asks for a retry when a genuine event can't be processed right now", async () => {
    live(() => Promise.reject(new Error("offline")));
    expect(await send(event)).toBe(500);
    live(() => new Response("{}", { status: 503 }));
    expect(await send(event)).toBe(500);
  });

  it("answers 200 for a bad signature and for orders that aren't ours, and never captures those", async () => {
    const f = live(() => Response.json({ id: "order_X1", amount: 100, receipt: "old-app-77", status: "attempted" }));
    expect(await send(event, "wrong")).toBe(200);
    expect(f).not.toHaveBeenCalled();
    expect(await send(event)).toBe(200);
    expect(f).toHaveBeenCalledTimes(1); // looked the order up, and left it alone
    live(() => Response.json({ error: { code: "BAD_REQUEST_ERROR" } }, { status: 400 }));
    expect(await send(event)).toBe(200);
  });

  it("knows its gateways", () => expect(gatewayFor("RAZORPAY")?.name).toBe("RAZORPAY"));
});
