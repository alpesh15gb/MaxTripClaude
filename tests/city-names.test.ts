import { describe, expect, it } from "vitest";
import { crossSellFor } from "@/components/booking/cross-sell";
import { createCabDraft } from "@/lib/booking/service";
import { cityOfPlace } from "@/lib/city-names";
import { db } from "@/lib/db";
import { addDays, toDay } from "@/lib/format";
import { cabs } from "@/lib/providers";

describe("the city of a written place", () => {
  it.each([
    ["Hyderabad Airport (HYD)", "HYD"],
    ["HYD", "HYD"],
    ["Goa Airport (GOI)", "GOA"],
    ["Rajiv Gandhi International Airport, Shamshabad, Hyderabad, Telangana 500409, India", "HYD"],
    ["MG Road, Bangalore, Karnataka, India", "BLR"],
    ["Hotel Sea View, Calangute, Goa, India", "GOA"],
    ["Mumbai International Airport, Maharashtra", "BOM"],
    ["Delhi Road, Meerut, Uttar Pradesh, India", undefined],
    ["Mumbai Highway, Pune, Maharashtra", "PNQ"],
  ])("%s", (place, code) => expect(cityOfPlace(place)).toBe(code));
});

describe("a margin for one pickup city", () => {
  it("is used for cabs picked up there, and nowhere else", async () => {
    const rule = await db.markupRule.create({ data: { name: "Cabs in Hyderabad", product: "CAB", channel: "ALL", city: "HYD", markupType: "FLAT", value: 333, priority: 99 } });
    try {
      const book = async (from: string) => {
        const q = { tripType: "AIRPORT" as const, from, to: "Somewhere", date: toDay(addDays(new Date(), 12)), time: "10:00", pax: 1 };
        return createCabDraft({ channel: "B2C" }, q, (await cabs().search(q))[0].id);
      };
      expect(await book("Hyderabad Airport (HYD)")).toMatchObject({ markup: 333, markupRuleId: rule.id });
      expect((await book("Chennai Airport (MAA)")).markupRuleId).not.toBe(rule.id);
    } finally {
      await db.markupRule.delete({ where: { id: rule.id } });
    }
  });
});

describe("suggestions after a hotel booking", () => {
  const stay = (code: string, city: string) =>
    crossSellFor({ kind: "HOTEL", search: { city: code, checkIn: "2027-02-01", checkOut: "2027-02-03", rooms: [{ adults: 2, children: 0 }] }, hotel: { city, area: "Beach Road" } } as never).map((o) => o.href).join(" ");
  it("offer cover within India for a stay in India, whatever the supplier calls the town", () => {
    expect(stay("GOA", "Calangute")).toContain("DOMESTIC");
    expect(stay("GOA", "Calangute")).not.toContain("INTERNATIONAL");
    expect(stay("BLR", "Bangalore")).toContain("to=BLR");
    expect(stay("DXB", "Dubai")).toContain("INTERNATIONAL");
  });
});
