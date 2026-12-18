// TripSafe insurance adapter.
// - Live (SUPPLIER_MODE=tripjack): plans and prices come from TripJack's TripSafe API with the one
//   TripJack key, and the policy is bought from the TripJack wallet (TRIPJACK_PAY_USER_ID) after
//   payment. Without a wallet user the policy stays "being issued" until staff issue it on TripJack
//   and enter the TripSafe ID (Admin > Bookings > the booking > Mark as issued).
// - Sandbox: plans from the coverage sheet priced from the admin's rate card, and a sandbox
//   TripSafe ID straight away.
import { db } from "@/lib/db";
import { rng } from "../mock/rng";
import { SupplierError } from "../types";
import type { BookResult, InsuranceProvider } from "../types";
import { bookLive, quoteLive } from "./live";
import { DEFAULT_RATE_CARD, PLAN_IDS, QuoteRefusal, tripsafePlans, type RateCard } from "./plans";

export const RATE_CARD_KEY = "tripsafe.rateCard";
const live = () => process.env.SUPPLIER_MODE === "tripjack" && !!process.env.TRIPJACK_API_KEY;

export async function loadRateCard(): Promise<RateCard> {
  const row = await db.setting.findUnique({ where: { key: RATE_CARD_KEY } });
  if (!row) return DEFAULT_RATE_CARD;
  try {
    const c = JSON.parse(row.value) as RateCard;
    if (!Array.isArray(c.bands) || !c.prices || PLAN_IDS.some((p) => !Array.isArray(c.prices[p]))) return DEFAULT_RATE_CARD;
    return c;
  } catch {
    return DEFAULT_RATE_CARD;
  }
}

export const tripsafe: InsuranceProvider = {
  name: "TRIPSAFE",
  async quote(q) {
    if (live()) return quoteLive(q);
    if (q.tripType === "DOMESTIC") throw new SupplierError("TripSafe covers international trips. For travel within India, no plan is available online yet.", "NOT_COVERED");
    const card = await loadRateCard();
    try {
      return tripsafePlans(card, q);
    } catch (e) {
      if (e instanceof QuoteRefusal) throw new SupplierError(e.message, "NOT_COVERED");
      throw e;
    }
  },
  async book(req): Promise<BookResult> {
    if (live()) return bookLive(req);
    const r = rng(req.supplierRef);
    const id = `TSSBX${Math.floor(r() * 9e9 + 1e9)}`;
    return { ok: true, supplierRef: req.supplierRef, status: "CONFIRMED", confirmationNo: id };
  },
};
