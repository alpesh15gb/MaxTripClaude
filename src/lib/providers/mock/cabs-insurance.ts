// Sandbox adapters for cabs and travel insurance.
// TripJack lists both as products, but API coverage is unconfirmed. Replace these with a real
// adapter (TripJack, or a dedicated partner) by implementing CabProvider / InsuranceProvider.
import { between, rng } from "./rng";
import type { BookResult, CabOption, CabProvider, InsurancePlan, InsuranceProvider } from "../types";

const CABS: Omit<CabOption, "id" | "total" | "distanceKm" | "durationMin" | "rating" | "vendor">[] = [
  { category: "HATCHBACK", model: "Swift, WagonR or similar", seats: 4, bags: 1, fuel: "CNG", inclusions: ["Driver allowance", "Base fare"], exclusions: ["Tolls & parking", "Night charges after 10 PM"], freeCancelHours: 1 },
  { category: "SEDAN", model: "Dzire, Etios or similar", seats: 4, bags: 2, fuel: "CNG / Diesel", inclusions: ["Driver allowance", "Base fare", "GST"], exclusions: ["Tolls & parking"], freeCancelHours: 1 },
  { category: "SUV", model: "Ertiga, Innova or similar", seats: 6, bags: 3, fuel: "Diesel", inclusions: ["Driver allowance", "Base fare", "GST"], exclusions: ["Tolls & parking"], freeCancelHours: 2 },
  { category: "PREMIUM", model: "Innova Crysta, Camry or similar", seats: 6, bags: 4, fuel: "Diesel / Hybrid", inclusions: ["Driver allowance", "Base fare", "GST", "Bottled water"], exclusions: ["Tolls & parking"], freeCancelHours: 4 },
  { category: "TEMPO", model: "Tempo Traveller 12 seater", seats: 12, bags: 8, fuel: "Diesel", inclusions: ["Driver allowance", "Base fare"], exclusions: ["Tolls, parking & state permits"], freeCancelHours: 6 },
];
const RATE: Record<string, number> = { HATCHBACK: 11, SEDAN: 13, SUV: 17, PREMIUM: 23, TEMPO: 28 };
const BASE: Record<string, number> = { HATCHBACK: 150, SEDAN: 200, SUV: 300, PREMIUM: 500, TEMPO: 900 };
const MIN_FARE: Record<string, number> = { HATCHBACK: 449, SEDAN: 549, SUV: 799, PREMIUM: 1199, TEMPO: 2499 };
const VENDORS = ["MaxDrive Partners", "CityLine Cabs", "Orbit Fleet", "Highway Wheels"];

export const mockCabs: CabProvider = {
  name: "MOCK",
  async search(q) {
    const r = rng(`${q.tripType}-${q.from}-${q.to}-${q.date}`);
    const km =
      q.tripType === "HOURLY" ? (q.hours ?? 8) * 10 : q.tripType === "AIRPORT" ? between(r, 18, 46) : between(r, 120, 480) * (q.tripType === "ROUND" ? 2 : 1);
    return CABS.map((c, i) => {
      let total = Math.max(MIN_FARE[c.category], Math.round(BASE[c.category] + km * RATE[c.category] * (0.95 + r() * 0.1)));
      if (q.tripType === "HOURLY") total = Math.round((q.hours ?? 8) * RATE[c.category] * 22);
      return {
        ...c,
        id: `${q.tripType}:${i}:${total}`,
        total: Math.round(total / 10) * 10,
        distanceKm: km,
        durationMin: Math.round(km * (q.tripType === "AIRPORT" ? 2.4 : 1.35)),
        rating: Math.round((4.2 + r() * 0.7) * 10) / 10,
        vendor: VENDORS[i % VENDORS.length],
      };
    });
  },
  async book(req): Promise<BookResult> {
    const r = rng(req.supplierRef);
    return { ok: true, supplierRef: req.supplierRef, status: "CONFIRMED", confirmationNo: `CB${Math.floor(r() * 9e6 + 1e6)}` };
  },
};

export const mockInsurance: InsuranceProvider = {
  name: "MOCK",
  async quote(q) {
    const days = Math.max(1, Math.round((new Date(q.endDate).getTime() - new Date(q.startDate).getTime()) / 86400000) + 1);
    const intl = q.tripType === "INTERNATIONAL";
    const ageLoad = q.ages.reduce((a, age) => a + (age > 60 ? 1.8 : age > 40 ? 1.25 : 1), 0) || q.travellers;
    // Each tier includes everything in the tier below, with higher limits.
    const L = (d: string, i: string) => (intl ? i : d);
    const plans: InsurancePlan[] = [
      {
        id: "ESS",
        insurer: "Shield General Insurance",
        name: intl ? "Essential Global" : "Essential Domestic",
        sumInsured: intl ? 3000000 : 500000,
        premium: Math.round(((intl ? 42 : 9) * days + (intl ? 160 : 49)) * ageLoad),
        highlights: ["Medical emergencies", "Trip cancellation", "Baggage loss"],
        covers: [
          { label: "Medical & hospitalisation", amount: L("₹5,00,000", "$30,000") },
          { label: "Trip cancellation", amount: L("₹15,000", "$500") },
          { label: "Loss of checked baggage", amount: L("₹10,000", "$250") },
          { label: "Flight delay (6+ hrs)", amount: L("₹1,500", "$50") },
        ],
      },
      {
        id: "PLUS",
        insurer: "Shield General Insurance",
        name: intl ? "Explorer Plus" : "Domestic Plus",
        sumInsured: intl ? 7500000 : 1000000,
        premium: Math.round(((intl ? 68 : 15) * days + (intl ? 240 : 79)) * ageLoad),
        highlights: ["Higher medical cover", "Loss of ID or passport", "Adventure sports"],
        covers: [
          { label: "Medical & hospitalisation", amount: L("₹10,00,000", "$100,000") },
          { label: "Trip cancellation", amount: L("₹40,000", "$1,500") },
          { label: "Loss of checked baggage", amount: L("₹25,000", "$500") },
          { label: "Flight delay (6+ hrs)", amount: L("₹3,000", "$100") },
          { label: "Loss of ID or passport", amount: L("₹5,000", "$250") },
          { label: "Adventure sports", amount: "Covered" },
        ],
        recommended: true,
      },
      {
        id: "MAX",
        insurer: "Harbor Assure",
        name: intl ? "Max Worldwide" : "Domestic Max",
        sumInsured: intl ? 25000000 : 2500000,
        premium: Math.round(((intl ? 110 : 26) * days + (intl ? 420 : 129)) * ageLoad),
        highlights: ["Top-tier medical", "Cancel for any reason", "24x7 concierge"],
        covers: [
          { label: "Medical & hospitalisation", amount: L("₹25,00,000", "$300,000") },
          { label: "Trip cancellation", amount: L("₹1,00,000", "$5,000") },
          { label: "Loss of checked baggage", amount: L("₹50,000", "$1,000") },
          { label: "Flight delay (6+ hrs)", amount: L("₹6,000", "$200") },
          { label: "Loss of ID or passport", amount: L("₹10,000", "$500") },
          { label: "Adventure sports", amount: "Covered" },
          { label: "Cancel for any reason", amount: "75% refund" },
          { label: "Baggage delay", amount: L("₹8,000", "$300") },
          { label: "Home burglary while away", amount: "₹1,00,000" },
          { label: "24x7 travel concierge", amount: "Included" },
        ],
      },
    ];
    return plans;
  },
  async book(req): Promise<BookResult> {
    const r = rng(req.supplierRef);
    return { ok: true, supplierRef: req.supplierRef, status: "CONFIRMED", confirmationNo: `POL${Math.floor(r() * 9e9 + 1e9)}` };
  },
};
