// Pure pricing functions (no DB) so they are easy to unit test.
import type { MarkupRule, PromoCode } from "@prisma/client";
import { round2 } from "@/lib/format";

export interface PricingContext {
  product: "FLIGHT" | "HOTEL" | "CAB" | "INSURANCE";
  channel: "B2C" | "CORPORATE";
  companyId?: string | null;
  airline?: string;
  origin?: string;
  destination?: string;
  cabin?: string;
  domestic?: boolean;
  city?: string;
  stars?: number;
}

/** How specific a rule is. More specific rules win over generic ones; then priority breaks ties. */
export function specificity(r: MarkupRule) {
  let s = 0;
  if (r.companyId) s += 32;
  if (r.airline) s += 8;
  if (r.origin) s += 4;
  if (r.destination) s += 4;
  if (r.cabin) s += 2;
  if (r.city) s += 8;
  if (r.minStars != null) s += 2;
  if (r.domestic != null) s += 1;
  if (r.channel !== "ALL") s += 1;
  return s;
}

export function ruleMatches(r: MarkupRule, c: PricingContext) {
  if (!r.active || r.product !== c.product) return false;
  if (r.channel !== "ALL" && r.channel !== c.channel) return false;
  if (r.companyId && r.companyId !== c.companyId) return false;
  if (r.airline && r.airline !== c.airline) return false;
  if (r.origin && r.origin !== c.origin) return false;
  if (r.destination && r.destination !== c.destination) return false;
  if (r.cabin && r.cabin !== c.cabin) return false;
  if (r.domestic != null && c.domestic != null && r.domestic !== c.domestic) return false;
  if (r.city && r.city !== c.city) return false;
  if (r.minStars != null && (c.stars ?? 0) < r.minStars) return false;
  return true;
}

/** The order rules are tried in: the first one that matches a trip is used. */
export const inOrder = (a: MarkupRule, b: MarkupRule) => specificity(b) - specificity(a) || b.priority - a.priority;

export function pickRule(rules: MarkupRule[], c: PricingContext) {
  return rules.filter((r) => ruleMatches(r, c)).sort(inOrder)[0];
}

/** Two active rules that can match the same trip with nothing to say which one goes first. */
export function rulesClash(a: MarkupRule, b: MarkupRule) {
  if (a.id === b.id || !a.active || !b.active || a.product !== b.product || inOrder(a, b) !== 0) return false;
  if (a.channel !== "ALL" && b.channel !== "ALL" && a.channel !== b.channel) return false;
  if ((a.companyId && b.channel === "B2C") || (b.companyId && a.channel === "B2C")) return false;
  return (["companyId", "airline", "origin", "destination", "cabin", "city", "domestic"] as const).every((k) => a[k] == null || b[k] == null || a[k] === b[k]);
}

/** Trips of this product that no general rule covers, so they can be sold at the supplier's price. */
export function uncovered(rules: MarkupRule[], product: PricingContext["product"]) {
  const general = rules.filter((r) => r.active && r.product === product && !r.companyId && !r.airline && !r.origin && !r.destination && !r.cabin && !r.city && r.minStars == null);
  const gaps: { channel: PricingContext["channel"]; domestic?: boolean }[] = [];
  for (const channel of ["B2C", "CORPORATE"] as const) {
    for (const domestic of product === "FLIGHT" ? [true, false] : [undefined]) {
      if (!general.some((r) => ruleMatches(r, { product, channel, domestic }))) gaps.push({ channel, domestic });
    }
  }
  return gaps;
}

export function markupFor(net: number, rule?: MarkupRule) {
  if (!rule) return 0;
  let m = rule.markupType === "FLAT" ? rule.value : (net * rule.value) / 100;
  if (rule.minAmount != null) m = Math.max(m, rule.minAmount);
  if (rule.maxAmount != null) m = Math.min(m, rule.maxAmount);
  return Math.round(m);
}

export type PromoCheck = { ok: true; discount: number; promo: PromoCode } | { ok: false; reason: string };

export function evaluatePromo(
  promo: PromoCode | null,
  input: { product: string; channel: "B2C" | "CORPORATE"; amount: number; userBookings: number; userUses: number; now?: Date },
): PromoCheck {
  const now = input.now ?? new Date();
  // The same words for a code that doesn't exist and one that isn't public yet, so guessing finds nothing.
  if (!promo || !promo.active || promo.validFrom > now || (promo.channel !== "ALL" && promo.channel !== input.channel)) return { ok: false, reason: "This code isn't valid." };
  if (promo.validTo && promo.validTo < now) return { ok: false, reason: "This offer has expired." };
  if (!promo.products.split(",").includes(input.product)) return { ok: false, reason: `This code doesn't apply to ${input.product.toLowerCase()}s.` };
  if (promo.usageLimit != null && promo.usedCount >= promo.usageLimit) return { ok: false, reason: "This offer is fully redeemed." };
  if (input.userUses >= promo.perUserLimit) return { ok: false, reason: "You've already used this code." };
  if (promo.firstBookingOnly && input.userBookings > 0) return { ok: false, reason: "This code is for your first booking only." };
  if (input.amount < promo.minOrder) return { ok: false, reason: `Add ₹${Math.ceil(promo.minOrder - input.amount).toLocaleString("en-IN")} more to use this code.` };
  let d = promo.discountType === "FLAT" ? promo.value : (input.amount * promo.value) / 100;
  if (promo.maxDiscount != null) d = Math.min(d, promo.maxDiscount);
  d = Math.min(d, input.amount - 1);
  return { ok: true, discount: Math.round(d), promo };
}

export interface PriceBreakdown {
  supplierFare: number;
  markup: number;
  addonsTotal: number;
  insuranceTotal: number;
  convenienceFee: number;
  gstOnFee: number;
  discount: number;
  total: number;
}

/**
 * Customer-facing total = net + markup + add-ons + travel insurance + fee + GST on (markup + fee) - discount.
 * The insurance premium already includes the insurer's GST.
 */
export function computeTotal(p: { supplierFare: number; markup: number; addonsTotal: number; insuranceTotal?: number; convenienceFee: number; gstRate: number; discount: number }): PriceBreakdown {
  const gstOnFee = round2(((p.convenienceFee + p.markup) * p.gstRate) / 100);
  const insuranceTotal = round2(p.insuranceTotal ?? 0);
  const gross = p.supplierFare + p.markup + p.addonsTotal + insuranceTotal + p.convenienceFee + gstOnFee;
  const discount = Math.min(p.discount, gross - 1);
  return {
    supplierFare: round2(p.supplierFare),
    markup: round2(p.markup),
    addonsTotal: round2(p.addonsTotal),
    insuranceTotal,
    convenienceFee: round2(p.convenienceFee),
    gstOnFee,
    discount: round2(discount),
    // The total is the sum of the whole-rupee lines the customer sees, so the receipt always adds up
    // (rounding each line and then the sum separately can differ by ₹1).
    total: Math.max(1, Math.round(p.supplierFare + p.markup) + Math.round(p.addonsTotal) + Math.round(insuranceTotal) + Math.round(p.convenienceFee) + Math.round(gstOnFee) - Math.round(discount)),
  };
}
