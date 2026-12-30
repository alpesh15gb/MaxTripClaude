import "server-only";
// How each product is sold now: paid for online, or as a request the travel desk calls back about.
// Staff switch it in admin Settings > What we sell online. A product that couldn't be booked by itself
// after payment (no TripJack wallet user, or test servers while payments are real) is request only too,
// so nobody pays for a booking that is bound to fail.
import { getSettings } from "@/lib/pricing";
import { paidButNotReal, paymentMode } from "@/lib/payments/real-money";
import { tripjackPayUserId } from "@/lib/providers/tripjack/account";

export const SALE_PRODUCTS = ["FLIGHT", "HOTEL", "CAB", "INSURANCE"] as const;
export type SaleProduct = (typeof SALE_PRODUCTS)[number];
export const saleKey = (p: string) => `sell.${p}`;
/** The saved value that switches online payment off. No saved value means online. */
export const REQUEST_ONLY = "request";

export type OfflineReason = "SWITCHED_OFF" | "NO_WALLET_USER" | "TEST_SERVER";

/** Cabs and policies are paid from the TripJack wallet of a named user. Without one, every booking fails after payment. */
const needsWalletUser = (product: string) => (product === "CAB" || product === "INSURANCE") && process.env.SUPPLIER_MODE === "tripjack" && !tripjackPayUserId();

/** Why this product can't be paid for online now, or null when it can. */
export async function offlineReason(product: string, settings?: Record<string, string>): Promise<OfflineReason | null> {
  if ((settings ?? (await getSettings()))[saleKey(product)] === REQUEST_ONLY) return "SWITCHED_OFF";
  const gateway = paymentMode();
  if (gateway !== "UNAVAILABLE" && paidButNotReal({ provider: gateway }, product)) return "TEST_SERVER";
  if (needsWalletUser(product)) return "NO_WALLET_USER";
  return null;
}
