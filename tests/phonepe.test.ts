import { createHash } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }), headers: async () => new Headers() }));

import { GET as comeBack } from "@/app/api/payments/phonepe/[txn]/route";
import { POST as webhook } from "@/app/api/webhooks/phonepe/route";
import { recheckGatewayRefunds, refundMoney } from "@/lib/booking/refunds";
import { checkWaitingPayment, createFlightDraft, handlePaymentResult, recheckOpenPayments, saveDetails, startCheckout } from "@/lib/booking/service";
import { db } from "@/lib/db";
import { addDays, toDay } from "@/lib/format";
import { gatewayFor } from "@/lib/payments";
import { phonepe, phonepeWebhookOk, readPhonepeEvent } from "@/lib/payments/phonepe";
import { modeProblem, paymentModeOf, testPayment } from "@/lib/payments/real-money";
import { searchedFlights } from "./search-helper";

const KEYS = { PAYMENT_MODE: "phonepe", PHONEPE_ENV: "sandbox", PHONEPE_CLIENT_ID: "cid", PHONEPE_CLIENT_VERSION: "1", PHONEPE_CLIENT_SECRET: "shh", PHONEPE_WEBHOOK_USERNAME: "hookuser", PHONEPE_WEBHOOK_PASSWORD: "hookpass1" };
const reply = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

// A stand-in for PhonePe with the answers its documentation shows.
type Call = { method: string; path: string; body?: Record<string, unknown>; auth: string | null };
let calls: Call[] = [];
let tokens = 0;
let badToken = "";
let orders: Record<string, { state: string; amount: number }> = {};
let refunds: Record<string, { state: string; amount: number }> = {};
let refundAnswer: "accept" | "refuse" | "drop" | "lose" = "accept";

function fakePhonepe(url: string, init: RequestInit): Response {
  const u = new URL(url);
  expect(u.origin).toBe("https://api-preprod.phonepe.com");
  const path = u.pathname.replace("/apis/pg-sandbox", "");
  const auth = new Headers(init.headers).get("authorization");
  if (path === "/v1/oauth/token") {
    const f = new URLSearchParams(String(init.body));
    calls.push({ method: "POST", path, auth, body: Object.fromEntries(f) });
    if (f.get("client_secret") !== "shh") return reply({ code: "UNAUTHORIZED" }, 401);
    return reply({ access_token: `tok${++tokens}`, expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: "O-Bearer" });
  }
  const body = init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined;
  calls.push({ method: init.method ?? "GET", path, body, auth });
  if (auth === `O-Bearer ${badToken}`) return reply({ code: "AUTHORIZATION_FAILED" }, 401);
  if (path === "/checkout/v2/pay") {
    orders[String(body!.merchantOrderId)] = { state: "PENDING", amount: Number(body!.amount) };
    return reply({ orderId: `OMO${body!.merchantOrderId}`, state: "PENDING", expireAt: 1, redirectUrl: "https://mercury-uat.phonepe.com/transact/uat_v2?token=abc" });
  }
  const o = path.match(/^\/checkout\/v2\/order\/([^/]+)\/status$/);
  if (o) {
    const x = orders[o[1]];
    if (!x) return reply({ code: "INVALID_MERCHANT_ORDER_ID", message: "No entry found" }, 400);
    return reply({ orderId: `OMO${o[1]}`, state: x.state, amount: x.amount, paymentDetails: x.state === "PENDING" ? [] : [{ transactionId: "OM1", paymentMode: "UPI_QR", state: x.state, amount: x.amount }] });
  }
  if (path === "/payments/v2/refund") {
    if (refundAnswer === "refuse") return reply({ code: "BAD_REQUEST", message: "Refund not allowed" }, 400);
    if (refundAnswer !== "lose") refunds[String(body!.merchantRefundId)] = { state: "PENDING", amount: Number(body!.amount) };
    if (refundAnswer !== "accept") throw new TypeError("network");
    return reply({ refundId: `OMR${body!.merchantRefundId}`, amount: body!.amount, state: "PENDING" });
  }
  const r = path.match(/^\/payments\/v2\/refund\/([^/]+)\/status$/);
  if (r && refunds[r[1]]) return reply({ refundId: `OMR${r[1]}`, merchantRefundId: r[1], ...refunds[r[1]], ...(refunds[r[1]].state === "FAILED" ? { errorCode: "BANK_DOWN" } : {}) });
  return reply({ code: "NOT_FOUND", message: "not found" }, 404);
}

beforeEach(() => {
  calls = [];
  orders = {};
  refunds = {};
  badToken = "";
  refundAnswer = "accept";
  delete (globalThis as { __mtPhonepe?: unknown }).__mtPhonepe;
  for (const [k, v] of Object.entries(KEYS)) vi.stubEnv(k, v);
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => fakePhonepe(url, init)));
});
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await db.gatewayRefund.updateMany({ where: { state: "PENDING" }, data: { state: "COMPLETED" } });
});

// Other test files empty the payments table, which these rows point at.
afterAll(async () => {
  await db.gatewayRefund.deleteMany();
  await db.alertLog.deleteMany(); // a repeated alert is held back, which would hide it from other tests
});

const s = { from: "DEL", to: "BOM", date: toDay(addDays(new Date(), 24)), pax: { adults: 1, children: 0, infants: 0 }, cabin: "ECONOMY" as const };
async function started() {
  const id = (await searchedFlights(s)).onward[0].fares[0].id;
  const b = await createFlightDraft({ channel: "B2C" }, s, [id]);
  await saveDetails(b.id, { travellers: [{ type: "ADULT", title: "Mr", firstName: "Ravi", lastName: "Kumar", gender: "M" }], contact: { name: "Ravi Kumar", email: "ravi@example.com", phone: "9876543210" } });
  const out = await startCheckout(b.id, "https://maxtravel.test");
  return { id: b.id, out, pay: await payOf(b.id) };
}
const payOf = (bookingId: string) => db.payment.findFirstOrThrow({ where: { bookingId }, orderBy: { createdAt: "desc" } });
const booking = (id: string) => db.booking.findUniqueOrThrow({ where: { id } });
const paidUp = (txn: string) => (orders[txn].state = "COMPLETED");
const comeBackFrom = (txn: string) => comeBack(new Request(`https://maxtravel.test/api/payments/phonepe/${txn}`), { params: Promise.resolve({ txn }) });
const sign = (u = "hookuser", p = "hookpass1") => createHash("sha256").update(`${u}:${p}`).digest("hex");
const hook = (body: unknown, auth = sign()) => webhook(new Request("https://maxtravel.test/api/webhooks/phonepe", { method: "POST", body: JSON.stringify(body), headers: { authorization: auth } }));
const refundOf = (paymentId: string) => db.gatewayRefund.findFirstOrThrow({ where: { paymentId }, orderBy: { createdAt: "desc" } });

describe("PhonePe settings", () => {
  it("needs every key and a named server, and never falls back to test payments", () => {
    expect(paymentModeOf(KEYS)).toBe("PHONEPE");
    for (const k of ["PHONEPE_ENV", "PHONEPE_CLIENT_ID", "PHONEPE_CLIENT_VERSION", "PHONEPE_CLIENT_SECRET"]) expect(paymentModeOf({ ...KEYS, [k]: "" })).toBe("UNAVAILABLE");
    expect(paymentModeOf({ ...KEYS, PHONEPE_ENV: "live-ish" })).toBe("UNAVAILABLE");
  });
  it("counts as real money only on the live server", () => {
    expect(testPayment("PHONEPE", KEYS)).toBe(true);
    expect(testPayment("PHONEPE", { ...KEYS, PHONEPE_ENV: "production" })).toBe(false);
    const trips = { SUPPLIER_MODE: "tripjack", TRIPJACK_BASE_URL: "https://api.tripjack.com" };
    expect(modeProblem("PHONEPE", { ...KEYS, ...trips })).toMatch(/test mode/);
    expect(modeProblem("PHONEPE", { ...KEYS, ...trips, PHONEPE_ENV: "production" })).toBeNull();
  });
});

describe("paying with PhonePe", () => {
  it("creates the order in paise and sends the customer to PhonePe's page", async () => {
    const { out, pay } = await started();
    expect(out).toEqual({ kind: "redirect", url: "https://mercury-uat.phonepe.com/transact/uat_v2?token=abc" });
    expect(pay).toMatchObject({ provider: "PHONEPE", test: true, gid: `OMO${pay.merchantTxnId}`, status: "INITIATED" });
    const sent = calls.find((c) => c.path === "/checkout/v2/pay")!;
    expect(sent.auth).toMatch(/^O-Bearer tok/);
    expect(sent.body).toMatchObject({ merchantOrderId: pay.merchantTxnId, amount: Math.round(pay.amount * 100), paymentFlow: { type: "PG_CHECKOUT", merchantUrls: { redirectUrl: `https://maxtravel.test/api/payments/phonepe/${pay.merchantTxnId}` } } });
    expect(JSON.stringify(sent.body)).not.toMatch(/ravi|98765/i);
  });

  it("signs in once for many calls, and again when PhonePe withdraws the token", async () => {
    const { pay } = await started();
    await phonepe.status({ merchantTxnId: pay.merchantTxnId });
    expect(calls.filter((c) => c.path === "/v1/oauth/token")).toHaveLength(1);
    badToken = `tok${tokens}`;
    expect((await phonepe.status({ merchantTxnId: pay.merchantTxnId })).status).toBe("PENDING");
    expect(calls.filter((c) => c.path === "/v1/oauth/token")).toHaveLength(2);
  });

  it("books the trip when the customer returns from a finished payment", async () => {
    const { id, pay } = await started();
    paidUp(pay.merchantTxnId);
    const res = await comeBackFrom(pay.merchantTxnId);
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toMatch(new RegExp(`/booking/${id}$`));
    expect((await booking(id)).status).toBe("CONFIRMED");
    expect(await payOf(id)).toMatchObject({ status: "SUCCESS", method: "UPI" });
  });

  it("books nothing when someone opens the return link without paying", async () => {
    const { id, pay } = await started();
    expect((await comeBackFrom(pay.merchantTxnId)).headers.get("location")).toMatch(`/booking/${id}`);
    expect((await booking(id)).status).toBe("PENDING_PAYMENT");
    expect((await payOf(id)).status).toBe("INITIATED");
  });

  it("doesn't ask PhonePe about a payment that isn't ours", async () => {
    expect((await comeBackFrom("MTXSTRANGER")).headers.get("location")).toMatch(/\/trips\?payment=error$/);
    expect(calls).toHaveLength(0);
  });

  it("lets the customer try again after a failed payment", async () => {
    const { id, pay } = await started();
    orders[pay.merchantTxnId].state = "FAILED";
    await comeBackFrom(pay.merchantTxnId);
    expect((await booking(id)).status).toBe("PAYMENT_FAILED");
    expect((await startCheckout(id, "https://maxtravel.test")).kind).toBe("redirect");
  });

  it("finds a payment that finishes while the customer waits, asking at most every four seconds", async () => {
    const { id, pay } = await started();
    const t = Date.now();
    await checkWaitingPayment(id, t);
    paidUp(pay.merchantTxnId);
    await checkWaitingPayment(id, t + 1000);
    expect((await payOf(id)).status).toBe("INITIATED");
    await checkWaitingPayment(id, t + 5000);
    expect((await booking(id)).status).toBe("CONFIRMED");
  });

  it("is found by the background check when the customer never comes back", async () => {
    const { id, pay } = await started();
    paidUp(pay.merchantTxnId);
    await recheckOpenPayments(Date.now() + 5 * 60_000);
    expect((await booking(id)).status).toBe("CONFIRMED");
  });

  it("refunds a payment whose amount doesn't fit the booking", async () => {
    const { id, pay } = await started();
    orders[pay.merchantTxnId] = { state: "COMPLETED", amount: 100 };
    await comeBackFrom(pay.merchantTxnId);
    expect((await booking(id)).status).toBe("PAYMENT_FAILED");
    expect(calls.find((c) => c.path === "/payments/v2/refund")?.body).toMatchObject({ originalMerchantOrderId: pay.merchantTxnId, amount: 100 });
  });
});

describe("PhonePe webhook", () => {
  it("checks the username and password hash", () => {
    expect(phonepeWebhookOk(sign())).toBe(true);
    expect(phonepeWebhookOk(sign().toUpperCase())).toBe(true);
    expect(phonepeWebhookOk(sign("hookuser", "other"))).toBe(false);
    expect(phonepeWebhookOk("")).toBe(false);
    expect(phonepeWebhookOk(null)).toBe(false);
    vi.stubEnv("PHONEPE_WEBHOOK_PASSWORD", "");
    expect(phonepeWebhookOk(createHash("sha256").update("hookuser:").digest("hex"))).toBe(false);
  });

  it("books a paid order once, however often it is told", async () => {
    const { id, pay } = await started();
    paidUp(pay.merchantTxnId);
    const event = { event: "checkout.order.completed", payload: { merchantOrderId: pay.merchantTxnId, state: "COMPLETED", amount: 1 } };
    const all = await Promise.all([hook(event), hook(event), comeBackFrom(pay.merchantTxnId)]);
    expect(all.map((r) => r.status)).toEqual([200, 200, 303]);
    expect((await booking(id)).status).toBe("CONFIRMED");
    expect(await db.payment.count({ where: { bookingId: id, status: "SUCCESS" } })).toBe(1);
  });

  it("doesn't believe a message that claims success when PhonePe itself says pending", async () => {
    const { id, pay } = await started();
    expect((await hook({ event: "checkout.order.completed", payload: { merchantOrderId: pay.merchantTxnId, state: "COMPLETED", amount: pay.amount * 100 } })).status).toBe(200);
    expect((await payOf(id)).status).toBe("INITIATED");
  });

  it("refuses the wrong password without asking PhonePe anything", async () => {
    const { pay } = await started();
    calls = [];
    expect((await hook({ event: "checkout.order.completed", payload: { merchantOrderId: pay.merchantTxnId } }, sign("x", "y"))).status).toBe(401);
    expect(calls).toHaveLength(0);
  });

  it("asks PhonePe to send it again when we can't look the order up, and not for an unknown order", async () => {
    const { pay } = await started();
    delete orders[pay.merchantTxnId];
    expect((await hook({ event: "checkout.order.completed", payload: { merchantOrderId: pay.merchantTxnId } })).status).toBe(500);
    expect((await hook({ event: "checkout.order.completed", payload: { merchantOrderId: "SOMEONE-ELSE" } })).status).toBe(200);
  });

  it("reads refund events with and without the payload wrapper", () => {
    expect(readPhonepeEvent(JSON.stringify({ event: "pg.refund.completed", payload: { merchantRefundId: "R1", refundId: "OMR1", state: "COMPLETED" } }))).toMatchObject({ kind: "refund", merchantRefundId: "R1" });
    expect(readPhonepeEvent(JSON.stringify({ refundId: "OMR1", originalMerchantOrderId: "MTX1", state: "COMPLETED" }))).toMatchObject({ kind: "refund", gatewayId: "OMR1", merchantTxnId: "MTX1" });
    expect(() => readPhonepeEvent("not json")).toThrow(/JSON/);
  });
});

describe("PhonePe refunds", () => {
  async function paid() {
    const x = await started();
    paidUp(x.pay.merchantTxnId);
    await comeBackFrom(x.pay.merchantTxnId);
    return { id: x.id, pay: await payOf(x.id) };
  }

  it("counts an accepted refund and records when PhonePe finishes it", async () => {
    const { id, pay } = await paid();
    expect(await refundMoney(id, "t")).toMatchObject({ refunded: pay.amount, failed: 0 });
    const r = await refundOf(pay.id);
    expect(r).toMatchObject({ state: "PENDING", amount: pay.amount });
    refunds[r.id].state = "COMPLETED";
    expect((await hook({ event: "pg.refund.completed", payload: { merchantRefundId: r.id, state: "COMPLETED" } })).status).toBe(200);
    expect((await refundOf(pay.id)).state).toBe("COMPLETED");
    expect(await payOf(id)).toMatchObject({ status: "REFUNDED", refunded: pay.amount });
  });

  it("opens the payment again when the refund fails later, once", async () => {
    const { id, pay } = await paid();
    await db.booking.update({ where: { id }, data: { status: "CANCELLED", cancellation: JSON.stringify({ state: "DONE", refunded: pay.amount }) } });
    await refundMoney(id, "t");
    const r = await refundOf(pay.id);
    refunds[r.id].state = "FAILED";
    const event = { event: "pg.refund.failed", payload: { refundId: `OMR${r.id}`, state: "FAILED" } };
    await Promise.all([hook(event), hook(event)]);
    await recheckGatewayRefunds();
    expect(await payOf(id)).toMatchObject({ status: "SUCCESS", refunded: 0, refundError: expect.stringMatching(/couldn't complete it \(BANK_DOWN\)/) });
    expect(JSON.parse((await booking(id)).cancellation!)).toMatchObject({ refunded: 0, refundFailed: pay.amount });
    // Staff send it again, under a new number.
    expect((await refundMoney(id, "again")).refunded).toBe(pay.amount);
    expect((await refundOf(pay.id)).id).not.toBe(r.id);
  });

  it("is followed up without any webhook", async () => {
    const { id, pay } = await paid();
    await refundMoney(id, "t", 500);
    refunds[(await refundOf(pay.id)).id].state = "COMPLETED";
    await recheckGatewayRefunds(Date.now() + 10 * 60_000);
    expect((await refundOf(pay.id)).state).toBe("COMPLETED");
    expect(await payOf(id)).toMatchObject({ status: "SUCCESS", refunded: 500 });
  });

  it("sends one refund of a payment at a time", async () => {
    const { id, pay } = await paid();
    await refundMoney(id, "t", 100);
    expect(await refundMoney(id, "t", 100)).toMatchObject({ refunded: 0, failed: 100 });
    refunds[(await refundOf(pay.id)).id].state = "COMPLETED";
    expect((await refundMoney(id, "t", 100)).refunded).toBe(100);
  });

  it("keeps the money as held when PhonePe refuses", async () => {
    const { id, pay } = await paid();
    refundAnswer = "refuse";
    expect((await refundMoney(id, "t")).failed).toBe(pay.amount);
    expect(await payOf(id)).toMatchObject({ status: "SUCCESS", refunded: 0, refundingAt: null });
  });

  it("looks a refund up when the answer is lost, and never sends it twice when nobody knows", async () => {
    const one = await paid();
    refundAnswer = "drop"; // it arrived, the answer didn't
    expect((await refundMoney(one.id, "t")).refunded).toBe(one.pay.amount);
    const two = await paid();
    refundAnswer = "lose";
    expect((await refundMoney(two.id, "t")).failed).toBe(two.pay.amount);
    expect((await payOf(two.id)).refundingAt).not.toBeNull();
    const sent = calls.filter((c) => c.path === "/payments/v2/refund").length;
    await refundMoney(two.id, "t");
    expect(calls.filter((c) => c.path === "/payments/v2/refund")).toHaveLength(sent);
  });
});

describe("after moving from Razorpay", () => {
  it("still refunds and settles old payments with the gateway that took them", async () => {
    expect(gatewayFor("RAZORPAY")?.name).toBe("RAZORPAY");
    const { pay } = await started();
    await expect(handlePaymentResult({ provider: "RAZORPAY", merchantTxnId: pay.merchantTxnId, status: "SUCCESS", amount: pay.amount })).rejects.toThrow(/can't settle/);
  });
});
