import { describe, expect, it } from "vitest";
import type { MarkupRule, PromoCode } from "@prisma/client";
import { computeTotal, evaluatePromo, inOrder, markupFor, pickRule, rulesClash, uncovered } from "@/lib/pricing/engine";

const rule = (p: Partial<MarkupRule>): MarkupRule => ({
  id: p.id ?? "r", name: "r", product: "FLIGHT", channel: "ALL", companyId: null, airline: null, origin: null, destination: null,
  cabin: null, domestic: null, city: null, minStars: null, markupType: "PERCENT", value: 5, minAmount: null, maxAmount: null,
  priority: 0, active: true, createdAt: new Date(), updatedAt: new Date(), ...p,
} as MarkupRule);

const promo = (p: Partial<PromoCode>): PromoCode => ({
  id: "p", code: "TEST", description: "", discountType: "PERCENT", value: 10, maxDiscount: null, minOrder: 0, products: "FLIGHT,HOTEL",
  channel: "ALL", validFrom: new Date("2020-01-01"), validTo: null, usageLimit: null, usedCount: 0, perUserLimit: 1, firstBookingOnly: false,
  active: true, showOnSite: true, createdAt: new Date(), updatedAt: new Date(), ...p,
} as PromoCode);

describe("markup rules", () => {
  const rules = [
    rule({ id: "generic", value: 3 }),
    rule({ id: "indigo", airline: "6E", value: 2 }),
    rule({ id: "acme", companyId: "acme", value: 1 }),
    rule({ id: "hotel", product: "HOTEL", value: 10 }),
    rule({ id: "off", airline: "AI", active: false, value: 50 }),
  ];
  it("picks the most specific matching rule", () => {
    expect(pickRule(rules, { product: "FLIGHT", channel: "B2C", airline: "6E" })?.id).toBe("indigo");
    expect(pickRule(rules, { product: "FLIGHT", channel: "CORPORATE", companyId: "acme", airline: "6E" })?.id).toBe("acme");
    expect(pickRule(rules, { product: "FLIGHT", channel: "B2C", airline: "UK" })?.id).toBe("generic");
  });
  it("ignores inactive rules and other products", () => {
    expect(pickRule(rules, { product: "FLIGHT", channel: "B2C", airline: "AI" })?.id).toBe("generic");
    expect(pickRule(rules, { product: "CAB", channel: "B2C" })).toBeUndefined();
  });
  it("uses priority to break ties", () => {
    const r = [rule({ id: "a", priority: 1 }), rule({ id: "b", priority: 9 })];
    expect(pickRule(r, { product: "FLIGHT", channel: "B2C" })?.id).toBe("b");
  });
  it("applies percent, flat, min and max", () => {
    expect(markupFor(10000, rule({ value: 5 }))).toBe(500);
    expect(markupFor(10000, rule({ markupType: "FLAT", value: 299 }))).toBe(299);
    expect(markupFor(1000, rule({ value: 5, minAmount: 150 }))).toBe(150);
    expect(markupFor(100000, rule({ value: 5, maxAmount: 2000 }))).toBe(2000);
    expect(markupFor(5000)).toBe(0);
  });
});

describe("what the markups page says about the rules", () => {
  it("lists rules in the order they are used", () => {
    const rules = [rule({ id: "all", priority: 50 }), rule({ id: "home", domestic: true }), rule({ id: "acme", companyId: "acme" }), rule({ id: "low", airline: "6E" }), rule({ id: "high", airline: "AI", priority: 1 })];
    expect([...rules].sort(inOrder).map((r) => r.id)).toEqual(["acme", "high", "low", "home", "all"]);
  });
  it("warns only about rules that can meet with nothing to choose between them", () => {
    const goa = rule({ id: "a", product: "HOTEL", city: "GOA" });
    expect(rulesClash(goa, { ...goa, id: "b" })).toBe(true);
    expect(rulesClash(goa, goa)).toBe(false);
    expect(rulesClash(goa, { ...goa, id: "b", priority: 1 })).toBe(false);
    expect(rulesClash(goa, { ...goa, id: "b", city: "DEL" })).toBe(false);
    expect(rulesClash(goa, { ...goa, id: "b", active: false })).toBe(false);
    expect(rulesClash(rule({ id: "c", channel: "B2C" }), rule({ id: "d", channel: "CORPORATE" }))).toBe(false);
    expect(rulesClash(rule({ id: "e", domestic: true }), rule({ id: "f", channel: "B2C" }))).toBe(true);
  });
  it("finds trips no general rule covers", () => {
    expect(uncovered([rule({})], "FLIGHT")).toEqual([]);
    expect(uncovered([rule({ domestic: true }), rule({ id: "x", domestic: false })], "FLIGHT")).toEqual([]);
    expect(uncovered([rule({ domestic: true }), rule({ id: "x", domestic: false, channel: "B2C" })], "FLIGHT")).toEqual([{ channel: "CORPORATE", domestic: false }]);
    expect(uncovered([rule({ product: "HOTEL", city: "GOA" })], "HOTEL")).toHaveLength(2);
  });
});

describe("totals", () => {
  it("adds fee and GST on markup plus fee, then subtracts discount", () => {
    const t = computeTotal({ supplierFare: 5000, markup: 200, addonsTotal: 400, convenienceFee: 199, gstRate: 18, discount: 300 });
    expect(t.gstOnFee).toBeCloseTo(71.82, 2);
    expect(t.total).toBe(Math.round(5000 + 200 + 400 + 199 + 71.82 - 300));
  });
  it("never discounts below ₹1", () => {
    const t = computeTotal({ supplierFare: 100, markup: 0, addonsTotal: 0, convenienceFee: 0, gstRate: 18, discount: 5000 });
    expect(t.total).toBe(1);
  });
});

describe("promo codes", () => {
  const base = { product: "FLIGHT", channel: "B2C" as const, amount: 8000, userBookings: 0, userUses: 0 };
  it("gives a capped percentage discount", () => {
    const r = evaluatePromo(promo({ value: 10, maxDiscount: 500 }), base);
    expect(r.ok && r.discount).toBe(500);
  });
  it("gives a flat discount", () => {
    const r = evaluatePromo(promo({ discountType: "FLAT", value: 750 }), base);
    expect(r.ok && r.discount).toBe(750);
  });
  it("rejects expired, not-started, wrong product and wrong channel codes", () => {
    expect(evaluatePromo(promo({ validTo: new Date("2021-01-01") }), base).ok).toBe(false);
    expect(evaluatePromo(promo({ validFrom: new Date(Date.now() + 864e5) }), base).ok).toBe(false);
    expect(evaluatePromo(promo({ products: "HOTEL" }), base).ok).toBe(false);
    expect(evaluatePromo(promo({ channel: "CORPORATE" }), base).ok).toBe(false);
    expect(evaluatePromo(null, base).ok).toBe(false);
  });
  it("enforces minimum order, usage limits and first-booking rule", () => {
    const r = evaluatePromo(promo({ minOrder: 10000 }), base);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toContain("2,000");
    expect(evaluatePromo(promo({ usageLimit: 5, usedCount: 5 }), base).ok).toBe(false);
    expect(evaluatePromo(promo({ perUserLimit: 1 }), { ...base, userUses: 1 }).ok).toBe(false);
    expect(evaluatePromo(promo({ firstBookingOnly: true }), { ...base, userBookings: 2 }).ok).toBe(false);
  });
});
