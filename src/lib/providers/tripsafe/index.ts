// TripSafe insurance adapter. TripJack's documents for TripSafe describe the plans and covers but
// no booking API, so:
// - quotes come from the plans on the coverage sheet, priced from the admin's rate card;
// - sandbox mode issues a sandbox TripSafe ID straight away;
// - live mode records the sale as paid and leaves the policy "being issued" until the admin issues
//   it on TripJack and enters the TripSafe ID (Admin > Bookings > the booking > Mark as issued).
import { db } from "@/lib/db";
import { rng } from "../mock/rng";
import { SupplierError } from "../types";
import type { BookResult, InsuranceProvider } from "../types";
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
    if (q.tripType === "DOMESTIC") throw new SupplierError("TripSafe covers international trips. For travel within India, no plan is available online yet.", "NOT_COVERED");
    const card = await loadRateCard();
    if (live() && !card.confirmed) throw new SupplierError("Insurance prices are being updated. Please check back shortly.", "RATES_NOT_SET");
    try {
      return tripsafePlans(card, q);
    } catch (e) {
      if (e instanceof QuoteRefusal) throw new SupplierError(e.message, "NOT_COVERED");
      throw e;
    }
  },
  async book(req): Promise<BookResult> {
    if (live()) return { ok: true, supplierRef: req.supplierRef, status: "PENDING", message: "Your TripSafe policy is being issued" };
    const r = rng(req.supplierRef);
    const id = `TSSBX${Math.floor(r() * 9e9 + 1e9)}`;
    return { ok: true, supplierRef: req.supplierRef, status: "CONFIRMED", confirmationNo: id };
  },
};
