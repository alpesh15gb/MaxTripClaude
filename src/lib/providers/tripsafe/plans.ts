// TripSafe (TripJack's travel insurance and global assistance package) plans, copied from
// "TripSafe | Coverage Sheet" (September 2025) and the TripSafe brochure. Insurance covers are
// underwritten by Aditya Birla Health Insurance; 24/7 assistance is provided by Across Assist.
// Amounts are in US dollars, per traveller, exactly as the coverage sheet lists them.
// Premiums are not in TripJack's documents, so they come from a rate card the admin maintains
// (see RateCard below and /admin/insurance).
import type { InsurancePlan, InsuranceSearch } from "../types";

export const PLAN_IDS = ["CLASSIC_SILVER", "CLASSIC_GOLD", "SILVER_PLUS", "GOLD_PLUS", "PLATINUM", "TITANIUM"] as const;
export type PlanId = (typeof PLAN_IDS)[number];

export const PLAN_NAME: Record<PlanId, string> = {
  CLASSIC_SILVER: "Classic Silver",
  CLASSIC_GOLD: "Classic Gold",
  SILVER_PLUS: "Silver Plus",
  GOLD_PLUS: "Gold Plus",
  PLATINUM: "Platinum",
  TITANIUM: "Titanium",
};

export const INSURER = "Aditya Birla Health Insurance";
export const PRODUCT = "TripSafe by MaxTravel";

type Row = { label: string; values: (string | null)[]; deductible?: string };
const $ = (n: number) => `$${n.toLocaleString("en-US")}`;
const all = (v: string): string[] => Array(6).fill(v);

/** Coverage sheet rows, in the order: Classic Silver, Classic Gold, Silver Plus, Gold Plus, Platinum, Titanium. */
export const COVERS: Row[] = [
  { label: "In-patient care for illness & injury", values: [50000, 100000, 50000, 100000, 250000, 500000].map($), deductible: "$100" },
  { label: "Automatic extension", values: all("Up to 7 days") },
  { label: "Outpatient care", values: [5000, 5000, 20000, 35000, 35000, 35000].map($), deductible: "$100" },
  { label: "Daily hospital allowance", values: [null, null, null, "$25/day, up to 5 days", "$50/day, up to 5 days", "$50/day, up to 5 days"], deductible: "2 days" },
  { label: "Medical evacuation", values: [10000, 10000, 20000, 25000, 30000, 30000].map($), deductible: "$100" },
  { label: "Repatriation of mortal remains", values: [10000, 10000, 20000, 25000, 30000, 30000].map($) },
  { label: "Dental expenses", values: [200, 200, 400, 400, 500, 500].map($), deductible: "$50" },
  { label: "Personal accident (AD, PTD, PPD)", values: [10000, 10000, 25000, 35000, 35000, 35000].map($) },
  { label: "Personal accident on a common carrier", values: [null, null, $(5000), $(5000), $(5000), $(5000)] },
  { label: "Loss of passport", values: [null, null, $(300), $(300), $(350), $(350)], deductible: "$50" },
  { label: "Trip cancellation, interruption or curtailment", values: [300, 500, 1500, 2000, 2000, 2000].map($), deductible: "$100" },
  { label: "Loss of checked-in baggage", values: [200, 400, 1000, 1000, 1000, 1000].map($), deductible: "$100" },
  { label: "Delay of checked-in baggage", values: [100, 100, 100, 150, 150, 150].map($), deductible: "6 hours" },
  { label: "Hotel overbooking", values: [null, null, null, $(600), $(600), $(600)], deductible: "$50" },
  { label: "Return of minor child", values: [null, null, null, $(500), $(500), $(500)] },
  { label: "Hijack distress allowance", values: [null, null, null, "$50/day, up to 4 days", "$50/day, up to 4 days", "$50/day, up to 4 days"], deductible: "6 hours" },
  { label: "Identity document theft or loss", values: [null, null, $(300), $(500), $(500), $(500)] },
  { label: "Trip delay", values: [100, 200, 300, 300, 350, 350].map($), deductible: "6 hours" },
  { label: "Missed connection", values: [null, null, $(750), $(1000), $(1000), $(1000)], deductible: "6 hours" },
  { label: "Mugging cover", values: [null, null, $(200), $(250), $(300), $(300)] },
  { label: "Compassionate visit travel", values: [null, null, $(750), $(1000), $(1000), $(1000)] },
  { label: "Adventure sports injury", values: [null, null, $(20000), $(20000), $(20000), $(20000)], deductible: "$100" },
  { label: "Cruise cover", values: [null, null, null, null, $(2500), $(2500)] },
  { label: "Upgrade to business class", values: [null, null, null, null, null, $(500)] },
  { label: "Gadget cover", values: [null, null, null, null, null, $(500)], deductible: "$100" },
  { label: "Pre-existing disease (life-threatening situations only)", values: all("Up to $5,000") },
  { label: "Personal liability", values: all($(100000)), deductible: "$100" },
];

/** 24/7 travel assistance by Across Assist, included in every plan. */
export const ASSISTANCE = [
  "Dispatch of essential medicine",
  "Travel alert analyst",
  "Interpreter referral services",
  "Emergency cash delivery",
  "Legal referral services",
  "Visa expired assistance",
  "Lost luggage assistance",
  "Embassy referral services",
  "Police station support",
  "Minor children management",
  "Flower delivery assistance",
  "Passport lost assistance",
];

/** Benefits the TripSafe brochure lists alongside the insurance. */
export const EXTRAS = [
  "24/7 global travel assistance by Across Assist",
  "CyberSafe identity monitoring for one month, from 7 days before departure",
  "Free international data eSIM: 500 MB for up to 5 days in 72 countries",
  "Baggage protection by Blue Ribbon Bags: compensation if a mishandled bag isn't found in 96 hours (up to 2 bags)",
];

export const DISCLAIMER =
  "Pre-existing conditions are covered only in a life-threatening situation. The health insurance covers are a group policy issued to the master policy holder TripJack Pvt Ltd by Aditya Birla Health Insurance Co. Limited (IRDAI Reg. 153). Please read the policy wording on the insurer's website.";

const HIGHLIGHT: Record<PlanId, string> = {
  CLASSIC_SILVER: "24/7 global travel assistance",
  CLASSIC_GOLD: "Double the in-patient cover of Classic Silver",
  SILVER_PLUS: "Adventure sports, missed connections and passport loss",
  GOLD_PLUS: "Hotel overbooking and daily hospital allowance",
  PLATINUM: "Cruise cover and $250,000 in-patient care",
  TITANIUM: "Gadget cover and business class upgrade",
};

/* ---------------- Rate card ---------------- */

export interface RateCard {
  /** Set once the admin has entered TripJack's confirmed TripSafe rates. Live mode sells only then. */
  confirmed: boolean;
  /** Upper bound (days) of each trip-length band, ascending. */
  bands: number[];
  /** Net INR per traveller for each band, per plan (same length as bands). */
  prices: Record<PlanId, number[]>;
  /** Extra % on the base price by age; first matching upTo wins. Ages above the last band are not covered. */
  ageLoading: { upTo: number; pct: number }[];
  updatedAt?: string;
}

const scale = (base: number[], f: number) => base.map((x) => Math.round((x * f) / 10) * 10);
const BASE = [380, 620, 990, 1650, 2300, 3900];

/** Sandbox rates so the site works before TripJack shares its rate card. Not real prices. */
export const DEFAULT_RATE_CARD: RateCard = {
  confirmed: false,
  bands: [7, 15, 30, 60, 90, 180],
  prices: {
    CLASSIC_SILVER: scale(BASE, 1),
    CLASSIC_GOLD: scale(BASE, 1.3),
    SILVER_PLUS: scale(BASE, 1.6),
    GOLD_PLUS: scale(BASE, 2),
    PLATINUM: scale(BASE, 2.6),
    TITANIUM: scale(BASE, 3.4),
  },
  ageLoading: [
    { upTo: 40, pct: 0 },
    { upTo: 60, pct: 25 },
    { upTo: 70, pct: 60 },
    { upTo: 80, pct: 100 },
  ],
};

export function tripDays(q: Pick<InsuranceSearch, "startDate" | "endDate">) {
  return Math.max(1, Math.round((new Date(q.endDate).getTime() - new Date(q.startDate).getTime()) / 86400000) + 1);
}

export class QuoteRefusal extends Error {}

/** Net premium for all travellers, or a QuoteRefusal explaining why the trip can't be quoted. */
export function premiumFor(card: RateCard, plan: PlanId, q: Pick<InsuranceSearch, "startDate" | "endDate" | "ages">) {
  if (!q.ages.length || q.ages.some((a) => !Number.isFinite(a) || a < 0)) throw new QuoteRefusal("Enter the age of every traveller.");
  const days = tripDays(q);
  const band = card.bands.findIndex((b) => days <= b);
  if (band < 0) throw new QuoteRefusal(`Online plans cover trips of up to ${card.bands[card.bands.length - 1]} days. Contact us for a longer trip.`);
  const base = card.prices[plan]?.[band];
  if (!base) throw new QuoteRefusal("This plan isn't available for that trip length.");
  const maxAge = card.ageLoading[card.ageLoading.length - 1]?.upTo ?? 80;
  let total = 0;
  for (const age of q.ages) {
    const load = card.ageLoading.find((a) => age <= a.upTo);
    if (!load) throw new QuoteRefusal(`Online plans cover travellers up to ${maxAge} years old. Contact us for older travellers.`);
    total += base * (1 + load.pct / 100);
  }
  return Math.round(total);
}

/** Builds the six TripSafe plans for a search, priced from the rate card. */
export function tripsafePlans(card: RateCard, q: InsuranceSearch): InsurancePlan[] {
  return PLAN_IDS.map((id, i) => {
    const covers = COVERS.filter((c) => c.values[i]).map((c) => ({ label: c.label, amount: c.values[i]!, deductible: c.deductible }));
    const inpatient = [50000, 100000, 50000, 100000, 250000, 500000][i];
    return {
      id,
      insurer: INSURER,
      product: PRODUCT,
      name: PLAN_NAME[id],
      sumInsured: inpatient,
      sumInsuredLabel: $(inpatient),
      premium: premiumFor(card, id, q),
      highlights: [`${$(inpatient)} in-patient care`, `Trip cancellation up to ${COVERS[10].values[i]}`, HIGHLIGHT[id]],
      covers,
      extras: EXTRAS,
      recommended: id === "GOLD_PLUS",
    };
  });
}
