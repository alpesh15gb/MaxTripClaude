// What a customer may see of a booking's price. The supplier's fare and our margin stay on the server:
// GST on the margin is part of the fare line, because fee, GST and rate together would give the margin away.
import type { Booking } from "@prisma/client";
import { forCustomer } from "@/lib/site/customer-text";
import type { CancelPreview } from "./cancellation";
import type { CheckoutItinerary, Itinerary } from "./types";

type Priced = Pick<Booking, "markup" | "addonsTotal" | "insuranceTotal" | "convenienceFee" | "gstOnFee" | "discount" | "total">;

export interface CustomerPrice {
  /** The trip itself, taxes included. */
  fare: number;
  addonsTotal: number;
  insuranceTotal: number;
  convenienceFee: number;
  /** GST on the convenience fee only. */
  gstOnFee: number;
  discount: number;
  total: number;
}

/** Whole-rupee lines that add up to the total the customer pays. */
export function customerPrice(b: Priced): CustomerPrice {
  const charged = b.markup + b.convenienceFee;
  const gstOnFee = charged > 0 ? Math.round((b.gstOnFee * b.convenienceFee) / charged) : 0;
  const p = { addonsTotal: Math.round(b.addonsTotal), insuranceTotal: Math.round(b.insuranceTotal), convenienceFee: Math.round(b.convenienceFee), gstOnFee, discount: Math.round(b.discount), total: b.total };
  return { fare: Math.round(p.total + p.discount - p.addonsTotal - p.insuranceTotal - p.convenienceFee - p.gstOnFee), ...p };
}

/** The part of a saved trip the checkout form needs in the browser. Never the supplier's prices or references. */
export function checkoutItinerary(it: Itinerary): CheckoutItinerary {
  if (it.kind === "FLIGHT") return { kind: it.kind, refundable: it.fare.refundable, addons: it.addons, legs: Object.fromEntries(it.option.segments.map((s) => [s.id, `${s.from}–${s.to}`])), requires: it.requires, seatSelection: it.seatSelection };
  if (it.kind === "CAB") return { kind: it.kind, tripType: it.search.tripType, notes: it.notes };
  if (it.kind === "HOTEL") return { kind: it.kind, requires: { pan: !!it.panRequired, passport: !!it.passportRequired } };
  return { kind: it.kind };
}

/** A cancellation quote for the customer: one charges line, whoever keeps the money. */
export interface CustomerCancelPreview {
  held: number;
  charges: number;
  insuranceKept: number;
  refund: number;
  estimate: boolean;
  message?: string;
}
export const customerCancelPreview = (p: CancelPreview): CustomerCancelPreview => ({
  held: p.held,
  charges: Math.max(0, p.held - p.insuranceKept - p.refund),
  insuranceKept: p.insuranceKept,
  refund: p.refund,
  estimate: p.estimate,
  message: p.message ? forCustomer(p.message) : undefined,
});
