import { describe, expect, it } from "vitest";
import { categoryOf, mapQuotes } from "@/lib/providers/tripjack/cabs";
import { mockCabs } from "@/lib/providers/mock/cabs-insurance";
import { tripsafe } from "@/lib/providers/tripsafe";
import { COVERS, DEFAULT_RATE_CARD, PLAN_IDS, premiumFor, QuoteRefusal, tripDays, tripsafePlans } from "@/lib/providers/tripsafe/plans";
import { SupplierError, type InsuranceSearch } from "@/lib/providers/types";
import { addDays, toDay } from "@/lib/format";

const day = (n: number) => toDay(addDays(new Date(), n));
const loc = (city: string) => ({ type: "location", displayAddress: city, lat: 28.5, long: 77.1, address: { city, country: "India", postalCode: "110037" } });

// Shaped like the sample /cabs/v2/quotes response in TripJack's Cabs API v2 document.
const sample = {
  journeyInfo: { journeyType: "outstation", tripType: "roundtrip", pickupDateTime: "2027-01-10 09:00", returnDateTime: "2027-01-11 18:00", distance: "232.4 km", duration: 260 },
  routeDetails: { isDomestic: true, origin: loc("New Delhi"), destination: loc("Agra") },
  quotesInfo: [
    {
      vehicleType: "Sedan",
      vehicleCategory: "Economy",
      label: "Economy Sedan",
      paxCapacity: "4",
      luggageCapacity: "2",
      vehicleImages: ["https://img.example/sedan.png"],
      similarType: "Dzire or similar",
      quotes: [
        {
          vendorId: "V1",
          quotationId: "Q1",
          quoteChildId: "C1",
          fareBreakup: { onwardFare: 3000, backwardFare: 2800, totalFare: 5800, totalTax: 290 },
          policies: {
            cancellationPolicy: [
              { minHours: 24, refundPercentage: 100, description: "Full refund 24h before" },
              { minHours: 6, refundPercentage: 50, description: "Half refund 6h before" },
            ],
            inclusions: ["Tolls", "Driver allowance"],
            exclusions: ["Parking"],
            waitingTime: "45 mins free",
          },
        },
        { vendorId: "V2", quotationId: "Q2", quoteChildId: "C2", fareBreakup: { totalFare: 0 } },
      ],
    },
    {
      vehicleType: "SUV",
      vehicleCategory: "Premium",
      quotes: [{ vendorId: "V3", quotationId: "Q3", quoteChildId: "C3", fareBreakup: { totalFare: 9100.4, totalTax: 455 }, policies: { cancellationPolicy: [{ minHours: 12, refundPercentage: 0, description: "Non-refundable" }] } }],
    },
  ],
};

describe("TripJack cabs mapping", () => {
  it("turns quotes into cab options and drops zero fares", () => {
    const out = mapQuotes(sample as never);
    expect(out).toHaveLength(2);
    const [sedan, suv] = out;
    expect(sedan.id).toBe("sedan|economy|v1");
    expect(sedan.category).toBe("SEDAN");
    expect(sedan.total).toBe(5800);
    expect(sedan.onwardFare).toBe(3000);
    expect(sedan.returnFare).toBe(2800);
    expect(sedan.distanceKm).toBe(232);
    expect(sedan.freeCancelHours).toBe(24);
    expect(sedan.model).toBe("Dzire or similar");
    expect(sedan.quote).toMatchObject({ quotationId: "Q1", quoteChildId: "C1", vendorId: "V1", totalTax: 290 });
    expect(suv.category).toBe("PREMIUM");
    expect(suv.total).toBe(9100);
    expect(suv.freeCancelHours).toBe(-1); // no full-refund rule: non-refundable
  });

  it("puts vehicles into the right category", () => {
    expect(categoryOf({ vehicleType: "Tempo Traveller" })).toBe("TEMPO");
    expect(categoryOf({ vehicleType: "Innova Crysta" })).toBe("SUV");
    expect(categoryOf({ vehicleType: "Hatchback" })).toBe("HATCHBACK");
    expect(categoryOf({ vehicleType: "Car", vehicleCategory: "Luxury" })).toBe("PREMIUM");
    expect(categoryOf({ vehicleType: "Dzire" })).toBe("SEDAN");
  });
});

describe("Sandbox cabs", () => {
  it("prices a round trip higher than one way and filters by passengers", async () => {
    const base = { from: "New Delhi", to: "Agra", date: day(5), time: "09:00" };
    const one = await mockCabs.search({ ...base, tripType: "ONEWAY" });
    const round = await mockCabs.search({ ...base, tripType: "ROUND", returnDate: day(6), returnTime: "18:00" });
    const sedan = (l: typeof one) => l.find((c) => c.category === "SEDAN")!;
    expect(sedan(round).total).toBeGreaterThan(sedan(one).total);
    const big = await mockCabs.search({ ...base, tripType: "ONEWAY", pax: 7 });
    expect(big.length).toBeGreaterThan(0);
    expect(big.every((c) => c.seats >= 7)).toBe(true);
  });
});

describe("TripSafe plans and rate card", () => {
  const q: InsuranceSearch = { tripType: "INTERNATIONAL", destination: "Europe", startDate: "2027-03-01", endDate: "2027-03-10", travellers: 2, ages: [35, 65] };

  it("builds six plans from the coverage sheet", () => {
    const plans = tripsafePlans(DEFAULT_RATE_CARD, q);
    expect(plans.map((p) => p.id)).toEqual([...PLAN_IDS]);
    expect(plans[0].sumInsuredLabel).toBe("$50,000");
    expect(plans[5].sumInsuredLabel).toBe("$500,000");
    expect(plans.filter((p) => p.recommended).map((p) => p.id)).toEqual(["GOLD_PLUS"]);
    // Titanium has every cover; Classic Silver lacks the ones marked "-" on the sheet.
    expect(plans[5].covers.length).toBe(COVERS.filter((c) => c.values[5]).length);
    expect(plans[0].covers.some((c) => c.label === "Cruise cover")).toBe(false);
    const inpatient = plans[3].covers.find((c) => c.label.startsWith("In-patient"));
    expect(inpatient?.deductible).toBe("$100");
  });

  it("prices by trip length and age loading", () => {
    expect(tripDays(q)).toBe(10);
    const base = DEFAULT_RATE_CARD.prices.GOLD_PLUS[1]; // 8–15 days
    expect(premiumFor(DEFAULT_RATE_CARD, "GOLD_PLUS", q)).toBe(Math.round(base + base * 1.6));
  });

  it("refuses trips it can't quote", () => {
    expect(() => premiumFor(DEFAULT_RATE_CARD, "GOLD_PLUS", { ...q, endDate: "2027-12-31" })).toThrow(QuoteRefusal);
    expect(() => premiumFor(DEFAULT_RATE_CARD, "GOLD_PLUS", { ...q, ages: [85] })).toThrow(/80 years/);
  });

  it("only covers international trips", async () => {
    await expect(tripsafe.quote({ ...q, tripType: "DOMESTIC" })).rejects.toBeInstanceOf(SupplierError);
    const plans = await tripsafe.quote(q);
    expect(plans).toHaveLength(6);
  });
});
