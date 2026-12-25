// Razorpay Standard Checkout.
// 1. initiate: create an Order (amount in paise, receipt = our merchantTxnId) and send the shopper to
//    /pay/razorpay/[txn], which opens Razorpay's checkout with that order.
// 2. Razorpay posts razorpay_payment_id, razorpay_order_id and razorpay_signature to our callback.
//    The signature is HMAC-SHA256("order_id|payment_id", key secret); we check it, then read the
//    order's payments from Razorpay before treating anything as paid, and capture an authorised one.
// 3. Webhooks (payment.captured, payment.failed, order.paid) are signed with the webhook secret.
import { createHmac, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { RejectedCallback, type CallbackResult, type GatewayStatus, type InitiateInput, type InitiateResult, type PaymentGateway } from "./types";

const API = "https://api.razorpay.com/v1";

export const razorpayConfig = () => ({
  keyId: (process.env.RAZORPAY_KEY_ID || "").trim(),
  keySecret: (process.env.RAZORPAY_KEY_SECRET || "").trim(),
  webhookSecret: (process.env.RAZORPAY_WEBHOOK_SECRET || "").trim(),
});
/** Razorpay test keys start with rzp_test_; no real money moves with them. */
export const razorpayTestMode = () => razorpayConfig().keyId.startsWith("rzp_test_");

export class RazorpayError extends Error {
  constructor(message: string, public code?: string, public httpStatus?: number) {
    super(message);
  }
}

async function rz<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const c = razorpayConfig();
  if (!c.keyId || !c.keySecret) throw new RazorpayError("Razorpay keys are not set", "CONFIG");
  let res: Response;
  try {
    res = await fetch(API + path, {
      method,
      headers: { Authorization: `Basic ${Buffer.from(`${c.keyId}:${c.keySecret}`).toString("base64")}`, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new RazorpayError("Razorpay did not respond", "NETWORK");
  }
  const json = (await res.json().catch(() => null)) as (T & { error?: { code?: string; description?: string } }) | null;
  if (!res.ok || !json) throw new RazorpayError(json?.error?.description || `Razorpay error ${res.status}`, json?.error?.code, res.status);
  return json;
}

const paise = (rupees: number) => Math.round(rupees * 100);
const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};
export const hmac = (secret: string, data: string) => createHmac("sha256", secret).update(data).digest("hex");

/** Checks the signature Razorpay's checkout returns after a successful payment. */
export function checkoutSignatureOk(orderId: string, paymentId: string, signature: string, secret = razorpayConfig().keySecret) {
  return !!secret && !!signature && safeEqual(hmac(secret, `${orderId}|${paymentId}`), signature);
}
/** Checks the X-Razorpay-Signature header on a webhook against the raw body. */
export function webhookSignatureOk(rawBody: string, signature: string, secret = razorpayConfig().webhookSecret) {
  return !!secret && !!signature && safeEqual(hmac(secret, rawBody), signature);
}

interface RzOrder { id: string; amount: number; receipt?: string; status: string }
interface RzPayment { id: string; order_id: string; amount: number; currency: string; status: "created" | "authorized" | "captured" | "refunded" | "failed"; method?: string; amount_refunded?: number }

/** Settles an order from what Razorpay itself reports, capturing an authorised payment. */
async function settle(orderId: string): Promise<{ status: GatewayStatus; payment?: RzPayment }> {
  const { items } = await rz<{ items: RzPayment[] }>("GET", `/orders/${encodeURIComponent(orderId)}/payments`);
  const captured = items.find((p) => p.status === "captured");
  if (captured) return { status: "SUCCESS", payment: captured };
  const refunded = items.find((p) => p.status === "refunded");
  if (refunded) return { status: "REFUNDED", payment: refunded };
  const authorised = items.find((p) => p.status === "authorized");
  if (authorised) {
    const order = await rz<RzOrder>("GET", `/orders/${encodeURIComponent(orderId)}`);
    if (authorised.amount !== order.amount) return { status: "FAILED", payment: authorised };
    try {
      const done = await rz<RzPayment>("POST", `/payments/${authorised.id}/capture`, { amount: authorised.amount, currency: authorised.currency || "INR" });
      return { status: done.status === "captured" ? "SUCCESS" : "PENDING", payment: done };
    } catch (e) {
      // Captured meanwhile (auto-capture or the webhook): read again.
      const again = await rz<RzPayment>("GET", `/payments/${authorised.id}`).catch(() => null);
      if (again?.status === "captured") return { status: "SUCCESS", payment: again };
      throw e;
    }
  }
  if (items.length && items.every((p) => p.status === "failed")) return { status: "FAILED", payment: items[0] };
  return { status: "PENDING" };
}

async function txnForOrder(orderId: string, signed: boolean) {
  const pay = await db.payment.findFirst({ where: { gid: orderId, provider: "RAZORPAY" } });
  if (pay) return pay.merchantTxnId;
  // Anyone can post an unsigned callback, so that never makes us ask Razorpay about orders we don't know.
  if (!signed) throw new RejectedCallback("Unknown Razorpay order");
  const order = await rz<RzOrder>("GET", `/orders/${encodeURIComponent(orderId)}`).catch((e) => {
    if (e instanceof RazorpayError && (e.httpStatus === 400 || e.httpStatus === 404)) throw new RejectedCallback("Unknown Razorpay order");
    throw e;
  });
  // The Razorpay account may serve another app too: leave its orders alone (never capture them here).
  const ours = order.receipt ? await db.payment.findUnique({ where: { merchantTxnId: order.receipt } }) : null;
  if (!ours || ours.provider !== "RAZORPAY") throw new RejectedCallback("Unknown Razorpay order");
  return ours.merchantTxnId;
}

async function result(orderId: string, signed = true): Promise<CallbackResult> {
  const merchantTxnId = await txnForOrder(orderId, signed);
  const s = await settle(orderId);
  return { provider: "RAZORPAY", merchantTxnId, gid: orderId, status: s.status, amount: s.payment ? s.payment.amount / 100 : undefined, currency: s.payment?.currency || undefined, method: s.payment?.method?.toUpperCase(), raw: { orderId, paymentId: s.payment?.id, status: s.payment?.status } };
}

export const razorpay: PaymentGateway = {
  name: "RAZORPAY",

  async initiate(i: InitiateInput): Promise<InitiateResult> {
    const order = await rz<RzOrder>("POST", "/orders", {
      amount: paise(i.amount),
      currency: "INR",
      receipt: i.merchantTxnId.slice(0, 40),
      notes: { merchantTxnId: i.merchantTxnId, booking: i.description.slice(0, 250) },
    });
    return { redirectUrl: `/pay/razorpay/${encodeURIComponent(i.merchantTxnId)}`, gid: order.id, raw: { orderId: order.id, amount: order.amount } };
  },

  async verifyCallback(form) {
    const paymentId = String(form.get("razorpay_payment_id") ?? "");
    const orderId = String(form.get("razorpay_order_id") ?? "");
    const signature = String(form.get("razorpay_signature") ?? "");
    if (paymentId && orderId) {
      if (!checkoutSignatureOk(orderId, paymentId, signature)) throw new RejectedCallback("Razorpay signature did not match");
      return result(orderId);
    }
    // A failed or abandoned attempt: Razorpay sends error[...] fields, unsigned. Never trust them
    // to mark anything paid; read the order's real state instead.
    let failedOrder = String(form.get("order_id") ?? "");
    const meta = String(form.get("error[metadata]") ?? "");
    if (!failedOrder && meta) {
      try {
        failedOrder = String((JSON.parse(meta) as { order_id?: string }).order_id ?? "");
      } catch {
        /* ignore */
      }
    }
    if (!/^order_[A-Za-z0-9]+$/.test(failedOrder)) throw new RejectedCallback("Razorpay callback without an order");
    // Only what Razorpay reports counts. An order nobody paid yet stays open, and the booking page
    // offers to continue or start again.
    return result(failedOrder, false);
  },

  async verifyWebhook(rawBody, headers) {
    if (!webhookSignatureOk(rawBody, headers.get("x-razorpay-signature") ?? "")) throw new RejectedCallback("Webhook signature did not match");
    let body: { event?: string; payload?: { payment?: { entity?: RzPayment }; order?: { entity?: RzOrder } } };
    try {
      body = JSON.parse(rawBody);
    } catch {
      throw new RejectedCallback("Webhook body isn't JSON");
    }
    const orderId = body.payload?.payment?.entity?.order_id || body.payload?.order?.entity?.id;
    if (!orderId) return null;
    const r = await result(orderId);
    return r.status === "PENDING" && body.event === "payment.failed" ? { ...r, status: "FAILED" } : r;
  },

  async status(ref) {
    if (!ref.gid) return { status: "PENDING" };
    const s = await settle(ref.gid);
    return { status: s.status, amount: s.payment ? s.payment.amount / 100 : undefined, currency: s.payment?.currency || undefined, method: s.payment?.method?.toUpperCase(), raw: { orderId: ref.gid, paymentId: s.payment?.id, status: s.payment?.status } };
  },

  async refund(gid, amount) {
    let paymentId = gid;
    if (gid.startsWith("order_")) {
      const s = await settle(gid).catch((e: Error) => e);
      if (s instanceof Error) return { ok: false, raw: { reason: s.message } }; // only looked it up; nothing was sent
      if (s.status !== "SUCCESS" || !s.payment) return { ok: false, raw: { reason: "nothing captured" } };
      paymentId = s.payment.id;
    }
    let r: { id: string; status: string };
    try {
      r = await rz("POST", `/payments/${paymentId}/refund`, amount ? { amount: paise(amount) } : {});
    } catch (e) {
      const refused = e instanceof RazorpayError && (e.code === "CONFIG" || (e.httpStatus != null && e.httpStatus < 500));
      if (refused) return { ok: false, raw: { reason: e.message } };
      throw e;
    }
    return { ok: r.status === "processed" || r.status === "pending", raw: r };
  },
};

/** What the checkout page needs; never includes the secret. */
export async function checkoutOptions(merchantTxnId: string) {
  const pay = await db.payment.findUnique({ where: { merchantTxnId }, include: { booking: true } });
  if (!pay || pay.provider !== "RAZORPAY" || !pay.gid) return null;
  return { pay, keyId: razorpayConfig().keyId, orderId: pay.gid, amountPaise: paise(pay.amount) };
}
