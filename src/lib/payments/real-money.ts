// Two things must always go together: real trips need real money, and real money needs real trips.
// The supplier (SUPPLIER_MODE, TRIPJACK_*) and the gateway (PAYMENT_MODE, RAZORPAY_*, PAYGLOCAL_*) are
// set separately, so every payment and every supplier booking is checked against both here.

type Env = Record<string, string | undefined>;
export type PaymentMode = "RAZORPAY" | "PAYGLOCAL" | "MOCK" | "UNAVAILABLE";

// Set by the saved-key loader when a payment key can't be read, so nobody pays with the wrong settings.
const g = globalThis as unknown as { __mtPaymentsOff?: string };
export const setPaymentsOff = (reason: string | undefined) => {
  g.__mtPaymentsOff = reason;
};

/** Which gateway takes payments. A gateway that was asked for but isn't fully set up is never replaced by the sandbox. */
export function paymentModeOf(env: Env): PaymentMode {
  const m = (env.PAYMENT_MODE ?? "").trim().toLowerCase();
  if (!m || m === "mock") return "MOCK";
  if (m === "razorpay") return env.RAZORPAY_KEY_ID?.trim() && env.RAZORPAY_KEY_SECRET?.trim() ? "RAZORPAY" : "UNAVAILABLE";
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

/** The TripJack addresses in use, product by product. Those left empty are TripJack's test servers. */
const TRIPJACK_HOSTS = ["TRIPJACK_BASE_URL", "TRIPJACK_HOTEL_BASE_URL", "TRIPJACK_HOTEL_BOOKER_URL", "TRIPJACK_CABS_BASE_URL"];

/** True when a booking made now, for any product, would be a real one. */
export const supplierIsLive = (env: Env = process.env) => env.SUPPLIER_MODE === "tripjack" && TRIPJACK_HOSTS.some((n) => env[n]?.trim() && !isTestHost(env[n]!.trim()));

/** True when a "successful" payment with this provider moves no real money. */
export function testPayment(provider: string, env: Env = process.env) {
  if (provider === "MOCK") return true;
  if (provider === "RAZORPAY") return !(env.RAZORPAY_KEY_ID ?? "").trim().startsWith("rzp_live_");
  if (provider === "PAYGLOCAL") return !env.PAYGLOCAL_BASE_URL?.trim() || isTestHost(env.PAYGLOCAL_BASE_URL.trim());
  return false; // company wallet and credit
}

/** Why this gateway and the current supplier can't be used together, for staff. Null when they can. */
export function modeProblem(provider: string, env: Env = process.env): string | null {
  if (provider === "WALLET" || provider === "CREDIT") return null;
  if (provider === "UNAVAILABLE") return "Payments are switched off: PAYMENT_MODE names a gateway whose keys are missing or can't be read.";
  if (testPayment(provider, env)) return supplierIsLive(env) ? "TripJack makes real bookings, but payments are in test mode, so trips could be booked without being paid for." : null;
  return env.SUPPLIER_MODE === "tripjack" ? null : "Payments are real, but trips come from the sandbox, so customers would pay for bookings that don't exist.";
}
