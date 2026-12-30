// Two things must always go together: real trips need real money, and real money needs real trips.
// The supplier (SUPPLIER_MODE, TRIPJACK_*) and the gateway (PAYMENT_MODE, RAZORPAY_*, PHONEPE_*, PAYGLOCAL_*) are
// set separately, so every payment and every supplier booking is checked against both here.

import { gatewayName } from "./names";

type Env = Record<string, string | undefined>;
export type PaymentMode = "RAZORPAY" | "PHONEPE" | "PAYGLOCAL" | "MOCK" | "UNAVAILABLE";

// Set by the saved-key loader when a payment key can't be read, so nobody pays with the wrong settings.
const g = globalThis as unknown as { __mtPaymentsOff?: string };
export const setPaymentsOff = (reason: string | undefined) => {
  g.__mtPaymentsOff = reason;
};

const phonepeEnv = (env: Env) => {
  const v = env.PHONEPE_ENV?.trim().toLowerCase();
  return v === "production" || v === "sandbox" ? v : null;
};

/** Which gateway takes payments. A gateway that was asked for but isn't fully set up is never replaced by the sandbox. */
export function paymentModeOf(env: Env): PaymentMode {
  const m = (env.PAYMENT_MODE ?? "").trim().toLowerCase();
  if (!m || m === "mock") return "MOCK";
  if (m === "razorpay") return env.RAZORPAY_KEY_ID?.trim() && env.RAZORPAY_KEY_SECRET?.trim() ? "RAZORPAY" : "UNAVAILABLE";
  // PhonePe's keys don't show whether they are test ones, so the server is never assumed.
  if (m === "phonepe") return ["PHONEPE_CLIENT_ID", "PHONEPE_CLIENT_VERSION", "PHONEPE_CLIENT_SECRET"].every((k) => env[k]?.trim()) && phonepeEnv(env) ? "PHONEPE" : "UNAVAILABLE";
  if (m === "payglocal") return env.PAYGLOCAL_MERCHANT_ID?.trim() && env.PAYGLOCAL_BASE_URL?.trim() ? "PAYGLOCAL" : "UNAVAILABLE";
  return "UNAVAILABLE";
}
export const paymentMode = (): PaymentMode => (g.__mtPaymentsOff ? "UNAVAILABLE" : paymentModeOf(process.env));

const host = (url: string) => {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return url.toLowerCase();
  }
};
const TEST_HOST = /(^|[.-])(api)?(test|uat|sandbox|staging)([.-]|$)|^localhost$|^127\.|\.(test|invalid|localhost)$/;
const isTestHost = (url: string) => TEST_HOST.test(host(url));

/** The TripJack addresses each product uses. Those left empty are TripJack's test servers. */
const PRODUCT_HOSTS = {
  FLIGHT: ["TRIPJACK_BASE_URL"],
  HOTEL: ["TRIPJACK_HOTEL_BASE_URL", "TRIPJACK_HOTEL_BOOKER_URL"],
  CAB: ["TRIPJACK_CABS_BASE_URL"],
  INSURANCE: ["TRIPJACK_BASE_URL"],
} as const;
type ProductName = keyof typeof PRODUCT_HOSTS;
const PRODUCTS = Object.keys(PRODUCT_HOSTS) as ProductName[];
const LABEL: Record<ProductName, string> = { FLIGHT: "flights", HOTEL: "hotels", CAB: "cabs", INSURANCE: "insurance" };
const liveHost = (env: Env, name: string) => !!env[name]?.trim() && !isTestHost(env[name]!.trim());

/** True when a booking made now, for any product, could be a real one. */
export const supplierIsLive = (env: Env = process.env) => env.SUPPLIER_MODE === "tripjack" && PRODUCTS.some((p) => PRODUCT_HOSTS[p].some((n) => liveHost(env, n)));

/** True when this product is searched and booked on TripJack's live servers only. */
export const productIsLive = (product: string, env: Env = process.env) =>
  env.SUPPLIER_MODE === "tripjack" && product in PRODUCT_HOSTS && PRODUCT_HOSTS[product as ProductName].every((n) => liveHost(env, n));

/** True when a "successful" payment with this provider moves no real money. */
export function testPayment(provider: string, env: Env = process.env) {
  if (provider === "MOCK") return true;
  if (provider === "RAZORPAY") return !(env.RAZORPAY_KEY_ID ?? "").trim().startsWith("rzp_live_");
  if (provider === "PHONEPE") return phonepeEnv(env) !== "production";
  if (provider === "PAYGLOCAL") return !env.PAYGLOCAL_BASE_URL?.trim() || isTestHost(env.PAYGLOCAL_BASE_URL.trim());
  return false; // company wallet and credit
}

/** What customers pay with now, for staff. */
export function inUseText(env: Env = process.env) {
  const m = env === process.env ? paymentMode() : paymentModeOf(env);
  if (m === "UNAVAILABLE") return "Customers can't pay now.";
  if (m === "MOCK") return "Customers now see the sandbox page (no money moves).";
  return `Customers now pay with ${gatewayName(m)} (${testPayment(m, env) ? "test" : "live"} mode).`;
}

/** Why this gateway and the current supplier can't be used together, for staff. Null when they can. */
export function modeProblem(provider: string, env: Env = process.env): string | null {
  if (provider === "WALLET" || provider === "CREDIT") return null;
  if (provider === "UNAVAILABLE") return "Payments are switched off: PAYMENT_MODE names a gateway whose keys are missing or can't be read.";
  if (testPayment(provider, env)) return supplierIsLive(env) ? "TripJack makes real bookings, but payments are in test mode, so trips could be booked without being paid for." : null;
  if (env.SUPPLIER_MODE !== "tripjack") return "Payments are real, but trips come from the sandbox, so customers would pay for bookings that don't exist.";
  if (!PRODUCTS.some((p) => productIsLive(p, env))) return "Payments are real, but TripJack is on its test servers (an empty server address means the test one), so customers would pay for bookings that don't exist.";
  return null;
}

/** True while the site's own gateway takes real money. Company wallets and credit lines count as real then too. */
const siteTakesMoney = (env: Env) => ["RAZORPAY", "PHONEPE", "PAYGLOCAL"].includes(paymentModeOf(env)) && !testPayment(paymentModeOf(env), env);

/** True when paying for this product would take real money for a booking that isn't real. */
export function paidButNotReal(p: { provider: string; test?: boolean | null }, product: string, env: Env = process.env) {
  const real = p.provider === "WALLET" || p.provider === "CREDIT" ? siteTakesMoney(env) : !(p.test ?? testPayment(p.provider, env));
  return real && !productIsLive(product, env);
}

/** Products that can't be paid for because their own TripJack servers are still test ones, while others are live. */
export function closedProducts(env: Env = process.env): string[] {
  return siteTakesMoney(env) && !modeProblem(paymentModeOf(env), env) ? PRODUCTS.filter((p) => !productIsLive(p, env)).map((p) => LABEL[p]) : [];
}

/** For staff: which products stay closed. Null when none do. */
export function closedNotice(env: Env = process.env): string | null {
  const c = closedProducts(env);
  if (!c.length) return null;
  const names = c.length > 1 ? `${c.slice(0, -1).join(", ")} and ${c.at(-1)}` : c[0];
  return `Customers can't pay for ${names} yet, because the TripJack servers for ${c.length > 1 ? "them are" : "that are"} still test ones. Enter the live server addresses to open ${c.length > 1 ? "them" : "it"}.`;
}
