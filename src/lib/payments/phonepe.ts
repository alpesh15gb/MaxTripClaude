// PhonePe Payment Gateway, Standard Checkout v2. See docs/phonepe-api.md.
// 1. initiate: create an order (amount in paise, merchantOrderId = our merchantTxnId) and send the shopper to
//    the page PhonePe returns.
// 2. PhonePe sends the shopper back to /api/payments/phonepe/[txn]. That address carries no proof of payment,
//    so the order is always read from PhonePe before anything counts as paid.
// 3. Webhooks (/api/webhooks/phonepe) carry SHA256(username:password) in the Authorization header. The body
//    isn't signed, so it only tells us which order or refund to look up.
// 4. Refunds finish later: PhonePe first says PENDING. Each one is kept as a GatewayRefund and followed up.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { RejectedCallback, type CallbackResult, type GatewayStatus, type InitiateInput, type InitiateResult, type PaymentGateway } from "./types";

// Fixed here, never a setting: the client secret is only ever sent to PhonePe.
const HOSTS = {
  sandbox: { auth: "https://api-preprod.phonepe.com/apis/pg-sandbox/v1/oauth/token", pg: "https://api-preprod.phonepe.com/apis/pg-sandbox" },
  production: { auth: "https://api.phonepe.com/apis/identity-manager/v1/oauth/token", pg: "https://api.phonepe.com/apis/pg" },
} as const;

/** How long PhonePe's page stays open, in seconds (PhonePe allows 300 to 3600). Fares are held for minutes, not hours. */
const PAGE_OPEN_SECONDS = 20 * 60;

export const phonepeConfig = () => {
  const mode = (process.env.PHONEPE_ENV || "").trim().toLowerCase();
  return {
    env: mode === "production" || mode === "sandbox" ? mode : null,
    clientId: (process.env.PHONEPE_CLIENT_ID || "").trim(),
    clientVersion: (process.env.PHONEPE_CLIENT_VERSION || "").trim(),
    clientSecret: (process.env.PHONEPE_CLIENT_SECRET || "").trim(),
    webhookUser: (process.env.PHONEPE_WEBHOOK_USERNAME || "").trim(),
    webhookPassword: (process.env.PHONEPE_WEBHOOK_PASSWORD || "").trim(),
  } as const;
};

/** code CONFIG and AUTH mean the request itself was never sent. NETWORK means nobody knows whether it arrived. */
export class PhonepeError extends Error {
  constructor(message: string, public code?: string, public httpStatus?: number) {
    super(message);
  }
}
/** PhonePe certainly did not carry out the request. */
const refused = (e: unknown): e is PhonepeError =>
  e instanceof PhonepeError && (e.code === "CONFIG" || e.code === "AUTH" || (e.httpStatus != null && e.httpStatus >= 400 && e.httpStatus < 500 && e.httpStatus !== 408));

/* ---------------- Access token ---------------- */

type Token = { value: string; until: number };
const g = globalThis as unknown as { __mtPhonepe?: { key: string; token?: Token; asking?: Promise<Token> } };

async function askToken(): Promise<Token> {
  const c = phonepeConfig();
  if (!c.env || !c.clientId || !c.clientSecret || !c.clientVersion) throw new PhonepeError("PhonePe keys are not set", "CONFIG");
  let res: Response;
  try {
    res = await fetch(HOSTS[c.env].auth, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: c.clientId, client_version: c.clientVersion, client_secret: c.clientSecret, grant_type: "client_credentials" }).toString(),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new PhonepeError("PhonePe did not respond to the sign-in", "AUTH");
  }
  const json = (await res.json().catch(() => null)) as { access_token?: string; expires_at?: number; code?: string; message?: string } | null;
  if (!res.ok || !json?.access_token) throw new PhonepeError(`PhonePe refused the client id, version or secret (HTTP ${res.status}${json?.code ? `, ${json.code}` : ""})`, "AUTH", res.status);
  // expires_at is in seconds. Renewed a minute early, so it can't run out on the way. Without a date it is used once.
  return { value: json.access_token, until: json.expires_at ? json.expires_at * 1000 - 60_000 : 0 };
}

async function token(fresh = false): Promise<string> {
  const c = phonepeConfig();
  const key = createHash("sha256").update([c.env, c.clientId, c.clientVersion, c.clientSecret].join("|")).digest("hex");
  if (g.__mtPhonepe?.key !== key) g.__mtPhonepe = { key }; // other keys were saved
  const s = g.__mtPhonepe;
  if (!fresh && s.token && s.token.until > Date.now()) return s.token.value;
  s.asking ??= askToken().finally(() => (s.asking = undefined));
  s.token = await s.asking;
  return s.token.value;
}

/** Signs in with the keys in use now. Throws when PhonePe refuses them. */
export const checkPhonepeKeys = () => token(true).then(() => undefined);

/* ---------------- Calls ---------------- */

async function pp<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const c = phonepeConfig();
  if (!c.env) throw new PhonepeError("PHONEPE_ENV is not set to sandbox or production", "CONFIG");
  const base = HOSTS[c.env].pg;
  const send = async (t: string) => {
    try {
      return await fetch(base + path, {
        method,
        headers: { Authorization: `O-Bearer ${t}`, "Content-Type": "application/json", Accept: "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(20_000),
      });
    } catch {
      throw new PhonepeError("PhonePe did not respond", "NETWORK");
    }
  };
  let res = await send(await token());
  // A token can be withdrawn early. PhonePe did nothing with a request it answers with 401, so it is safe to repeat.
  if (res.status === 401) res = await send(await token(true));
  const json = (await res.json().catch(() => null)) as (T & { code?: string; message?: string }) | null;
  if (!res.ok || !json) throw new PhonepeError(json?.message || `PhonePe error ${res.status}`, json?.code, res.status);
  return json;
}

const paise = (rupees: number) => Math.round(rupees * 100);

/* ---------------- Orders ---------------- */

interface PpAttempt { transactionId?: string; paymentMode?: string; state?: string; errorCode?: string }
interface PpOrder { orderId?: string; state?: string; amount?: number; errorCode?: string; detailedErrorCode?: string; paymentDetails?: PpAttempt[] }

/** PhonePe's names for how someone paid, in the words the rest of the site uses. */
function methodOf(mode?: string) {
  if (!mode) return undefined;
  const m = mode.toUpperCase();
  if (m.startsWith("UPI")) return "UPI";
  if (m.includes("CARD")) return "CARD";
  if (m.startsWith("NET")) return "NETBANKING";
  return m;
}

export const orderStatus = (state?: string): GatewayStatus => (state === "COMPLETED" ? "SUCCESS" : state === "FAILED" ? "FAILED" : "PENDING");

async function readOrder(merchantTxnId: string) {
  const o = await pp<PpOrder>("GET", `/checkout/v2/order/${encodeURIComponent(merchantTxnId)}/status?details=false`);
  const status = orderStatus(o.state);
  const last = o.paymentDetails?.find((p) => p.state === "COMPLETED") ?? o.paymentDetails?.[0];
  // An order that is paid but doesn't say how much can't be checked against the booking.
  if (status === "SUCCESS" && !(typeof o.amount === "number" && o.amount > 0)) throw new PhonepeError("PhonePe didn't say how much was paid", "UNREADABLE");
  return {
    orderId: o.orderId,
    status,
    amount: status === "SUCCESS" ? o.amount! / 100 : undefined,
    method: methodOf(last?.paymentMode),
    raw: { orderId: o.orderId, transactionId: last?.transactionId, state: o.state, errorCode: o.errorCode ?? last?.errorCode, detail: o.detailedErrorCode },
  };
}

/** What PhonePe says about one of our own payments. */
export async function phonepeResult(merchantTxnId: string): Promise<CallbackResult> {
  // Anyone can open the return address, so it never makes us ask PhonePe about payments we don't know.
  const pay = /^[A-Za-z0-9_-]{1,63}$/.test(merchantTxnId) ? await db.payment.findUnique({ where: { merchantTxnId } }) : null;
  if (!pay || pay.provider !== "PHONEPE") throw new RejectedCallback("Unknown PhonePe order");
  const o = await readOrder(merchantTxnId);
  return { provider: "PHONEPE", merchantTxnId, gid: pay.gid ?? o.orderId, status: o.status, amount: o.amount, method: o.method, raw: o.raw };
}

/* ---------------- Refunds ---------------- */

export type RefundState = "PENDING" | "COMPLETED" | "FAILED";
interface PpRefund { refundId?: string; state?: string; errorCode?: string; detailedErrorCode?: string }

/** Anything that isn't clearly finished (PENDING, CONFIRMED or a new word) is still under way. */
export const refundState = (state?: string): RefundState => (state === "COMPLETED" ? "COMPLETED" : state === "FAILED" ? "FAILED" : "PENDING");

export async function readRefund(merchantRefundId: string) {
  const r = await pp<PpRefund>("GET", `/payments/v2/refund/${encodeURIComponent(merchantRefundId)}/status`);
  return { state: refundState(r.state), gatewayId: r.refundId, reason: [r.errorCode, r.detailedErrorCode].filter(Boolean).join(", ") || undefined };
}

const newRefundId = () => `MTR${Date.now().toString(36).toUpperCase()}${randomBytes(8).toString("hex").toUpperCase()}`;

async function refund(gid: string, amount?: number): Promise<{ ok: boolean; raw?: unknown }> {
  const pay = await db.payment.findFirst({ where: { gid, provider: "PHONEPE" } });
  if (!pay) return { ok: false, raw: { reason: "no such PhonePe payment here" } };
  // PhonePe takes one refund of an order at a time.
  const open = await db.gatewayRefund.findFirst({ where: { paymentId: pay.id, state: "PENDING" } });
  if (open) {
    const now = await readRefund(open.id).catch(() => null);
    if (now?.state !== "COMPLETED") return { ok: false, raw: { reason: "PhonePe is still working on an earlier refund of this payment. Send this one once that is done" } };
    await db.gatewayRefund.updateMany({ where: { id: open.id, state: "PENDING" }, data: { state: "COMPLETED", gatewayId: now.gatewayId ?? open.gatewayId } });
  }
  const rupees = amount ?? pay.amount;
  const row = await db.gatewayRefund.create({ data: { id: newRefundId(), paymentId: pay.id, amount: rupees } });
  const settle = (state: string, gatewayId?: string, reason?: string) => db.gatewayRefund.update({ where: { id: row.id }, data: { state, gatewayId, reason, checkedAt: new Date() } });
  let r: { state: RefundState; gatewayId?: string; reason?: string };
  try {
    const sent = await pp<PpRefund>("POST", "/payments/v2/refund", { merchantRefundId: row.id, originalMerchantOrderId: pay.merchantTxnId, amount: paise(rupees) });
    r = { state: refundState(sent.state), gatewayId: sent.refundId, reason: [sent.errorCode, sent.detailedErrorCode].filter(Boolean).join(", ") || undefined };
  } catch (e) {
    if (refused(e)) {
      await settle("FAILED", undefined, e.message);
      return { ok: false, raw: { reason: e.message } };
    }
    // No clear answer. Our own refund number tells whether PhonePe has it.
    const found = await readRefund(row.id).catch(() => null);
    if (!found) {
      await settle("UNCLEAR", undefined, (e as Error).message);
      throw e;
    }
    r = found;
  }
  await settle(r.state, r.gatewayId, r.reason);
  return { ok: r.state !== "FAILED", raw: { refundId: row.id, state: r.state, reason: r.reason } };
}

/* ---------------- Webhook ---------------- */

/** Checks the Authorization header: the SHA-256 of "username:password" as set on the webhook in the dashboard. */
export function phonepeWebhookOk(header: string | null, c = phonepeConfig()) {
  if (!c.webhookUser || !c.webhookPassword) return false;
  const got = /(?:^|[^0-9a-f])([0-9a-f]{64})(?:$|[^0-9a-f])/i.exec(header ?? "")?.[1]?.toLowerCase();
  const want = createHash("sha256").update(`${c.webhookUser}:${c.webhookPassword}`).digest("hex");
  return !!got && timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

export type PhonepeEvent = { kind: "order"; merchantTxnId: string } | { kind: "refund"; merchantRefundId?: string; gatewayId?: string; merchantTxnId?: string } | null;

/** Which order or refund a webhook is about. Its own claim of success is never used. */
export function readPhonepeEvent(rawBody: string): PhonepeEvent {
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    throw new RejectedCallback("Webhook body isn't JSON");
  }
  if (!body || typeof body !== "object") throw new RejectedCallback("Webhook body isn't an object");
  // PhonePe's own examples show some refund events without the "payload" wrapper.
  const p = (body.payload && typeof body.payload === "object" ? body.payload : body) as Record<string, unknown>;
  const text = (k: string) => (typeof p[k] === "string" && p[k] ? (p[k] as string) : undefined);
  const event = typeof body.event === "string" ? body.event : "";
  if (event.startsWith("pg.refund") || p.refundId || p.merchantRefundId) {
    return { kind: "refund", merchantRefundId: text("merchantRefundId"), gatewayId: text("refundId"), merchantTxnId: text("originalMerchantOrderId") };
  }
  const id = text("merchantOrderId");
  return id ? { kind: "order", merchantTxnId: id } : null;
}

export const phonepe: PaymentGateway = {
  name: "PHONEPE",

  async initiate(i: InitiateInput): Promise<InitiateResult> {
    const o = await pp<{ orderId?: string; state?: string; redirectUrl?: string }>("POST", "/checkout/v2/pay", {
      merchantOrderId: i.merchantTxnId,
      amount: paise(i.amount),
      expireAfter: PAGE_OPEN_SECONDS,
      metaInfo: { udf1: i.description.slice(0, 250) },
      paymentFlow: { type: "PG_CHECKOUT", merchantUrls: { redirectUrl: new URL(`/api/payments/phonepe/${encodeURIComponent(i.merchantTxnId)}`, i.callbackUrl).toString() } },
    });
    if (!o.orderId || !o.redirectUrl?.startsWith("https://")) throw new PhonepeError("PhonePe did not return a payment page");
    return { redirectUrl: o.redirectUrl, gid: o.orderId, raw: { orderId: o.orderId, state: o.state } };
  },

  verifyCallback: (form) => phonepeResult(String(form.get("txn") ?? "")),

  async status(ref) {
    const o = await readOrder(ref.merchantTxnId);
    return { status: o.status, amount: o.amount, method: o.method, raw: o.raw };
  },

  refund,
};
