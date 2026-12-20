import { describe, expect, it } from "vitest";
import { computeTotal } from "@/lib/pricing/engine";
import { cabFareFloor } from "@/lib/providers/tripjack/cabs";
import { cleanText, fixFreeWording, isNegativeTrait, placeLine, roomInclusions, splitAmenities, tidyPlace } from "@/lib/hotels/text";
import { terminalLabel, terminalName } from "@/lib/format";
import { amountOnly, tidyCoverText, withoutCruise } from "@/lib/insurance-text";

describe("checkout total", () => {
  it("adds up the whole-rupee lines the customer sees", () => {
    // 7,584 fare + 199 fee + 35.82 GST showed 7,819 in lines and 7,818 as the total before.
    const t = computeTotal({ supplierFare: 7584.4, markup: 0, addonsTotal: 0, convenienceFee: 199, gstRate: 18, discount: 0 });
    expect(t.gstOnFee).toBeCloseTo(35.82);
    expect(t.total).toBe(Math.round(7584.4) + 199 + Math.round(35.82));
  });
  it("never goes below ₹1", () => {
    expect(computeTotal({ supplierFare: 100, markup: 0, addonsTotal: 0, convenienceFee: 0, gstRate: 18, discount: 5000 }).total).toBe(1);
  });
});

describe("cab fare floor", () => {
  it("rejects fares far below a real per-km rate", () => {
    expect(cabFareFloor(37)).toBeGreaterThan(68);
    expect(cabFareFloor(232)).toBeLessThan(5800);
    expect(cabFareFloor(232, "ROUND", 2)).toBe(2 * cabFareFloor(232));
    expect(cabFareFloor(10)).toBe(200);
  });
});

describe("hotel text", () => {
  it("strips JSON left in policy text", () => {
    const out = cleanText('{"text":"Keep a fire extinguisher. "}');
    expect(out).not.toMatch(/[{}"]/);
    expect(out).toContain("fire extinguisher");
  });
  it("keeps -free words", () => {
    expect(fixFreeWording("Smoke-Complimentary rooms")).toBe("Smoke-Free rooms");
  });
  it("splits amenities that are not offered", () => {
    expect(isNegativeTrait("No Accessible Shuttle")).toBe(true);
    expect(isNegativeTrait("Pool")).toBe(false);
    const { offered, notOffered } = splitAmenities(["Pool", "No Accessible Shuttle"]);
    expect(offered).toEqual(["Pool"]);
    expect(notOffered).toEqual(["No Accessible Shuttle"]);
    expect(roomInclusions(["Breakfast", "No refund"]).map((x) => x.no)).toEqual([false, true]);
  });
  it("tidies place names", () => {
    expect(placeLine("Calangute", "Calangute")).toBe("Calangute");
    expect(placeLine("CALANGUTE", "", "goa")).toBe("Calangute, Goa");
    expect(tidyPlace("NEW DELHI")).toBe("New Delhi");
  });
});

describe("terminals", () => {
  it("never repeats the word", () => {
    expect(terminalName("Terminal 3")).toBe("3");
    expect(terminalName("T1D")).toBe("1D");
    expect(terminalLabel("terminal 3")).toBe("Terminal 3");
    expect(terminalLabel("")).toBe("");
  });
});

describe("insurance text", () => {
  it("reads naturally", () => {
    expect(`up to ${amountOnly("Upto ₹3,500")}`).toBe("up to ₹3,500");
    expect(tidyCoverText("Cover Upto ₹5,000")).toBe("Cover up to ₹5,000");
    expect(withoutCruise(["Trip delay", "Cruise Cover"])).toEqual(["Trip delay"]);
  });
});
