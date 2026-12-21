// Sandbox cab adapter. Same shapes as the TripJack Cabs API (cancellation rules, waiting time,
// meet & greet), with deterministic fares so demos and tests are repeatable.
import { between, rng } from "./rng";
import { AIRPORTS, CITIES } from "./data";
import type { BookResult, CabOption, CabPolicyRule, CabProvider } from "../types";

type Base = Omit<CabOption, "id" | "total" | "distanceKm" | "durationMin" | "rating" | "vendor" | "freeCancelHours" | "cancellation">;
const CABS: Base[] = [
  { category: "HATCHBACK", label: "Economy Hatchback", model: "Swift, WagonR or similar", seats: 4, bags: 1, fuel: "CNG", inclusions: ["Driver allowance", "Base fare"], exclusions: ["Tolls & parking", "Night charges after 10 PM"] },
  { category: "SEDAN", label: "Standard Sedan", model: "Dzire, Etios or similar", seats: 4, bags: 2, fuel: "CNG / Diesel", inclusions: ["Driver allowance", "Base fare", "GST"], exclusions: ["Tolls & parking"] },
  { category: "SUV", label: "Standard SUV", model: "Ertiga, Innova or similar", seats: 6, bags: 3, fuel: "Diesel", inclusions: ["Driver allowance", "Base fare", "GST"], exclusions: ["Tolls & parking"] },
  { category: "PREMIUM", label: "Premium SUV", model: "Innova Crysta, Camry or similar", seats: 6, bags: 4, fuel: "Diesel / Hybrid", inclusions: ["Driver allowance", "Base fare", "GST", "Bottled water"], exclusions: ["Tolls & parking"] },
  { category: "TEMPO", label: "Tempo Traveller", model: "Tempo Traveller 12 seater", seats: 12, bags: 8, fuel: "Diesel", inclusions: ["Driver allowance", "Base fare"], exclusions: ["Tolls, parking & state permits"] },
];
const RATE: Record<string, number> = { HATCHBACK: 11, SEDAN: 13, SUV: 17, PREMIUM: 23, TEMPO: 28 };
const BASE: Record<string, number> = { HATCHBACK: 150, SEDAN: 200, SUV: 300, PREMIUM: 500, TEMPO: 900 };
const MIN_FARE: Record<string, number> = { HATCHBACK: 449, SEDAN: 549, SUV: 799, PREMIUM: 1199, TEMPO: 2499 };
const FREE_CANCEL: Record<string, number> = { HATCHBACK: 2, SEDAN: 4, SUV: 6, PREMIUM: 24, TEMPO: 24 };

const policy = (h: number): CabPolicyRule[] => [
  { minHours: h, refundPercentage: 100, description: `Up to ${h} hours before pickup` },
  { minHours: 0, refundPercentage: 0, description: `Within ${h} hours of pickup` },
];

export const mockCabs: CabProvider = {
  name: "MOCK",
  async places(query) {
    const s = query.trim().toLowerCase();
    if (s.length < 2) return [];
    const air = AIRPORTS.filter((a) => a.country === "India" && (a.city.toLowerCase().includes(s) || a.code.toLowerCase() === s)).map((a) => ({ id: `mock:${a.code}`, label: `${a.city} Airport (${a.code})` }));
    const city = CITIES.filter((c) => c.country === "India" && c.name.toLowerCase().includes(s)).map((c) => ({ id: `mock:city:${c.code}`, label: c.name }));
    return [...air, ...city].slice(0, 8);
  },
  async search(q) {
    const r = rng(`${q.tripType}-${q.from}-${q.to}-${q.date}`);
    const round = q.tripType === "ROUND";
    const legKm = q.tripType === "HOURLY" ? (q.hours ?? 8) * 10 : q.tripType === "AIRPORT" ? between(r, 18, 46) : between(r, 120, 480);
    const km = legKm * (round ? 2 : 1);
    const pax = q.pax ?? 1;
    return CABS.filter((c) => c.seats >= pax).map((c) => {
      let leg = Math.max(MIN_FARE[c.category], Math.round(BASE[c.category] + legKm * RATE[c.category] * (0.95 + r() * 0.1)));
      if (q.tripType === "HOURLY") leg = Math.max(MIN_FARE[c.category], Math.round((q.hours ?? 8) * RATE[c.category] * 22));
      leg = Math.round(leg / 10) * 10;
      const total = leg * (round ? 2 : 1);
      const h = FREE_CANCEL[c.category];
      return {
        ...c,
        id: `mock|${c.category.toLowerCase()}`,
        total,
        taxes: Math.round(total * 0.05),
        onwardFare: round ? leg : undefined,
        returnFare: round ? leg : undefined,
        distanceKm: km,
        durationMin: Math.round(legKm * (q.tripType === "AIRPORT" ? 2.4 : 1.35)),
        rating: Math.round((4.2 + r() * 0.7) * 10) / 10,
        freeCancelHours: h,
        cancellation: policy(h),
        waitingTime: q.tripType === "AIRPORT" ? "60 min free waiting at the airport" : "30 min free waiting",
        meetAndGreet: q.tripType === "AIRPORT" ? "Driver meets you with a name placard at arrivals" : undefined,
        vendor: "MaxTravel sandbox fleet",
      };
    });
  },
  async book(req): Promise<BookResult> {
    const r = rng(req.supplierRef);
    const ref = `TJS${Math.floor(r() * 9e12 + 1e12)}`;
    return { ok: true, supplierRef: ref, status: "CONFIRMED", confirmationNo: ref };
  },
  async status(ref) {
    return { ok: true, supplierRef: ref, status: "CONFIRMED", confirmationNo: ref };
  },
  async cancelQuote(_ref, ctx) {
    // Sandbox: the cab's own cancellation rules, by hours left before pickup.
    const rules = ((ctx.itinerary as { cab?: { cancellation?: { minHours: number; refundPercentage: number }[] } } | undefined)?.cab?.cancellation ?? [])
      .slice()
      .sort((a, b) => b.minHours - a.minHours);
    const hours = ctx.travelDate ? (ctx.travelDate.getTime() - Date.now()) / 3600_000 : Infinity;
    const rule = rules.find((r) => hours >= r.minHours);
    const refund = Math.round((ctx.paid * (rule ? rule.refundPercentage : rules.length ? 0 : 100)) / 100);
    return { refund, charges: ctx.paid - refund };
  },
  async cancel() {
    return { ok: true };
  },
};
