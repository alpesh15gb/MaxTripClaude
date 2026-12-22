import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { checkoutSignatureOk, hmac, razorpay, webhookSignatureOk } from "@/lib/payments/razorpay";

type Pay = { id: string; order_id: string; amount: number; currency: string; status: string; method?: string };
let payments: Pay[] = [];
let calls: { method: string; path: string; body?: Record<string, unknown>; auth: string | null }[] = [];
const reply = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

function fakeRazorpay(url: string, init: RequestInit): Response {
  const u = new URL(url);
  expect(u.origin).toBe("https://api.razorpay.com");
  const path = u.pathname.replace(/^\/v1/, "");
  const body = init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined;
  calls.push({ method: init.method ?? "GET", path, body, auth: new Headers(init.headers).get("authorization") });
  if (path === "/orders" && init.method === "POST") return reply({ id: "order_ABC123", amount: body!.amount, receipt: body!.receipt, status: "created" });
  if (path === "/orders/order_ABC123") return reply({ id: "order_ABC123", amount: 125050, receipt: "MTX-1", status: "attempted" });
  if (path === "/orders/order_ABC123/payments") return reply({ items: payments });
  const cap = path.match(/^\/payments\/(pay_\w+)\/capture$/);
  if (cap) {
    const p = payments.find((x) => x.id === cap[1])!;
    p.status = "captured";
    return reply(p);
  }
  const ref = path.match(/^\/payments\/(pay_\w+)\/refund$/);
  if (ref) return reply({ id: "rfnd_1", status: "processed" });
  return reply({ error: { code: "BAD_REQUEST_ERROR", description: "not found" } }, 404);
}

// Orders are only settled when their receipt is one of our own payments.
beforeAll(async () => {
  await db.payment.deleteMany({ where: { merchantTxnId: "MTX-1" } });
  await db.booking.deleteMany({ where: { ref: "MTRZPTEST" } });
  await db.booking.create({ data: { ref: "MTRZPTEST", product: "FLIGHT", title: "HYD → DEL", payments: { create: { provider: "RAZORPAY", merchantTxnId: "MTX-1", gid: "order_ABC123", amount: 1250.5 } } } });
});

beforeEach(() => {
  payments = [];
  calls = [];
  vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_key");
  vi.stubEnv("RAZORPAY_KEY_SECRET", "shh");
  vi.stubEnv("RAZORPAY_WEBHOOK_SECRET", "hook");
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => fakeRazorpay(url, init)));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};

describe("Razorpay", () => {
  it("checks checkout and webhook signatures", () => {
    const sig = hmac("shh", "order_1|pay_1");
    expect(checkoutSignatureOk("order_1", "pay_1", sig)).toBe(true);
    expect(checkoutSignatureOk("order_1", "pay_2", sig)).toBe(false);
    expect(checkoutSignatureOk("order_1", "pay_1", "")).toBe(false);
    const raw = '{"event":"payment.captured"}';
    expect(webhookSignatureOk(raw, hmac("hook", raw))).toBe(true);
    expect(webhookSignatureOk(raw + " ", hmac("hook", raw))).toBe(false);
  });

  it("creates an order in paise and sends the shopper to our checkout page", async () => {
    const r = await razorpay.initiate({ merchantTxnId: "MTX-1", amount: 1250.5, customer: { name: "A", email: "a@b.in", phone: "9000000000" }, callbackUrl: "x", description: "Flight HYD-DEL" });
    expect(r.gid).toBe("order_ABC123");
    expect(r.redirectUrl).toBe("/pay/razorpay/MTX-1");
    expect(calls[0].body).toMatchObject({ amount: 125050, currency: "INR", receipt: "MTX-1" });
    expect(calls[0].auth).toBe(`Basic ${Buffer.from("rzp_test_key:shh").toString("base64")}`);
  });

  it("captures an authorised payment after a signed return and reports success", async () => {
    payments = [{ id: "pay_1", order_id: "order_ABC123", amount: 125050, currency: "INR", status: "authorized", method: "upi" }];
    const r = await razorpay.verifyCallback(form({ razorpay_payment_id: "pay_1", razorpay_order_id: "order_ABC123", razorpay_signature: hmac("shh", "order_ABC123|pay_1") }));
    expect(r).toMatchObject({ merchantTxnId: "MTX-1", gid: "order_ABC123", status: "SUCCESS", amount: 1250.5, method: "UPI" });
    expect(calls.some((c) => c.path === "/payments/pay_1/capture" && c.body?.amount === 125050)).toBe(true);
  });

  it("refuses a return with a forged signature", async () => {
    payments = [{ id: "pay_1", order_id: "order_ABC123", amount: 125050, currency: "INR", status: "captured" }];
    await expect(razorpay.verifyCallback(form({ razorpay_payment_id: "pay_1", razorpay_order_id: "order_ABC123", razorpay_signature: "bad" }))).rejects.toThrow(/signature/);
  });

  it("doesn't capture a payment for a different amount", async () => {
    payments = [{ id: "pay_1", order_id: "order_ABC123", amount: 100, currency: "INR", status: "authorized" }];
    const r = await razorpay.verifyCallback(form({ razorpay_payment_id: "pay_1", razorpay_order_id: "order_ABC123", razorpay_signature: hmac("shh", "order_ABC123|pay_1") }));
    expect(r.status).toBe("FAILED");
    expect(calls.some((c) => c.path.endsWith("/capture"))).toBe(false);
  });

  it("ignores an unsigned return for an order this site didn't start", async () => {
    calls.length = 0;
    await expect(razorpay.verifyCallback(form({ order_id: "order_STRANGER" }))).rejects.toThrow(/Unknown/);
    expect(calls).toHaveLength(0);
  });

  it("treats an unsigned failure as failed, reading the order from Razorpay", async () => {
    payments = [{ id: "pay_2", order_id: "order_ABC123", amount: 125050, currency: "INR", status: "failed" }];
    const r = await razorpay.verifyCallback(form({ "error[code]": "BAD_REQUEST_ERROR", "error[metadata]": JSON.stringify({ payment_id: "pay_2", order_id: "order_ABC123" }) }));
    expect(r).toMatchObject({ merchantTxnId: "MTX-1", status: "FAILED" });
  });

  it("never marks paid from an unsigned post that claims success", async () => {
    payments = [];
    const r = await razorpay.verifyCallback(form({ order_id: "order_ABC123", status: "captured" }));
    expect(r.status).toBe("PENDING");
  });

  it("verifies a webhook and settles from Razorpay's own records", async () => {
    payments = [{ id: "pay_1", order_id: "order_ABC123", amount: 125050, currency: "INR", status: "captured", method: "card" }];
    const raw = JSON.stringify({ event: "payment.captured", payload: { payment: { entity: { id: "pay_1", order_id: "order_ABC123", status: "captured" } } } });
    const ok = await razorpay.verifyWebhook!(raw, new Headers({ "x-razorpay-signature": hmac("hook", raw) }));
    expect(ok).toMatchObject({ merchantTxnId: "MTX-1", status: "SUCCESS", method: "CARD" });
    await expect(razorpay.verifyWebhook!(raw, new Headers({ "x-razorpay-signature": hmac("other", raw) }))).rejects.toThrow(/signature/);
  });

  it("refunds the captured payment of an order", async () => {
    payments = [{ id: "pay_1", order_id: "order_ABC123", amount: 125050, currency: "INR", status: "captured" }];
    const r = await razorpay.refund("order_ABC123", 500);
    expect(r.ok).toBe(true);
    expect(calls.find((c) => c.path === "/payments/pay_1/refund")?.body).toEqual({ amount: 50000 });
  });
});
