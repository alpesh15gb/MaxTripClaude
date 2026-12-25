// Client-safe constants for the admin panel (no server-only imports here).

export const PRODUCTS = ["FLIGHT", "HOTEL", "CAB", "INSURANCE"] as const;
export type AdminProduct = (typeof PRODUCTS)[number];

export const PRODUCT_LABEL: Record<string, string> = {
  FLIGHT: "Flights",
  HOTEL: "Hotels",
  CAB: "Cabs",
  INSURANCE: "Insurance",
};
export const PRODUCT_SINGULAR: Record<string, string> = {
  FLIGHT: "Flight",
  HOTEL: "Hotel",
  CAB: "Cab",
  INSURANCE: "Insurance",
};
/** Hex colours used by the hand-rolled charts (match theme tokens). */
export const PRODUCT_COLOR: Record<string, string> = {
  FLIGHT: "#5c31ee", // brand-600
  HOTEL: "#ff7b3e", // accent-400
  CAB: "#10b981", // emerald-500
  INSURANCE: "#0ea5e9", // sky-500
};
export const PRODUCT_TINT: Record<string, string> = {
  FLIGHT: "bg-brand-50 text-brand-600",
  HOTEL: "bg-accent-50 text-accent-600",
  CAB: "bg-emerald-50 text-emerald-600",
  INSURANCE: "bg-sky-50 text-sky-600",
};

// Mirrors STAGES / STAGE_LABEL in src/lib/funnel.ts (that file is server-only).
export const STAGES = ["SEARCH", "RESULTS", "SELECT", "TRAVELLERS", "PAYMENT", "COMPLETED"] as const;
export type AdminStage = (typeof STAGES)[number];
export const STAGE_LABEL: Record<string, string> = {
  SEARCH: "Searched",
  RESULTS: "Viewed results",
  SELECT: "Picked an option",
  TRAVELLERS: "Entered traveller details",
  PAYMENT: "Reached payment",
  COMPLETED: "Booked",
};
export const STAGE_SHORT: Record<string, string> = {
  SEARCH: "Search",
  RESULTS: "Results",
  SELECT: "Select",
  TRAVELLERS: "Travellers",
  PAYMENT: "Payment",
  COMPLETED: "Booked",
};
export const stageRank = (s: string) => STAGES.indexOf(s as AdminStage);

export const STATUSES = ["DRAFT", "PENDING_APPROVAL", "PENDING_PAYMENT", "PAYMENT_FAILED", "CONFIRMED", "FAILED", "CANCELLING", "CANCELLED", "REJECTED"] as const;

export const CHANNEL_LABEL: Record<string, string> = { ALL: "All channels", B2C: "B2C", CORPORATE: "Corporate" };

export const CABINS = [
  { value: "ECONOMY", label: "Economy" },
  { value: "PREMIUM_ECONOMY", label: "Premium Economy" },
  { value: "BUSINESS", label: "Business" },
  { value: "FIRST", label: "First" },
];

export const FEE_KEYS = [
  { key: "fee.FLIGHT", label: "Flights", channel: "B2C" },
  { key: "fee.HOTEL", label: "Hotels", channel: "B2C" },
  { key: "fee.CAB", label: "Cabs", channel: "B2C" },
  { key: "fee.INSURANCE", label: "Insurance", channel: "B2C" },
  { key: "fee.corporate.FLIGHT", label: "Flights", channel: "CORPORATE" },
  { key: "fee.corporate.HOTEL", label: "Hotels", channel: "CORPORATE" },
  { key: "fee.cancellation", label: "Cancellation", channel: "ALL" },
] as const;

export function pct(n: number, digits = 1) {
  if (!Number.isFinite(n)) return "—";
  const v = Math.abs(n) >= 10 ? n.toFixed(0) : n.toFixed(digits);
  return `${v.replace(/\.0$/, "")}%`;
}

/** Compact rupee amount for chart axes: ₹1.2L, ₹3.4Cr, ₹12K */
export function compactInr(n: number) {
  const a = Math.abs(n);
  if (a >= 1e7) return `₹${(n / 1e7).toFixed(a >= 1e8 ? 0 : 1).replace(/\.0$/, "")}Cr`;
  if (a >= 1e5) return `₹${(n / 1e5).toFixed(a >= 1e6 ? 0 : 1).replace(/\.0$/, "")}L`;
  if (a >= 1e3) return `₹${(n / 1e3).toFixed(a >= 1e4 ? 0 : 1).replace(/\.0$/, "")}K`;
  return `₹${Math.round(n)}`;
}

export const marginOf = (b: { markup: number; convenienceFee: number; discount: number }) => b.markup + b.convenienceFee - b.discount;

/** "+₹1,234" / "−₹56" */
export function signed(n: number) {
  const r = Math.round(n);
  const abs = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(Math.abs(r));
  return r < 0 ? `−${abs}` : `+${abs}`;
}

export const REFUND_MARK = "Refund verified by admin";
