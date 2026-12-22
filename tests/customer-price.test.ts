import { beforeAll, describe, expect, it } from "vitest";
import { createFlightDraft, createHotelDraft } from "@/lib/booking/service";
import { checkoutItinerary, customerCancelPreview, customerPrice } from "@/lib/booking/customer-price";
import type { Itinerary } from "@/lib/booking/types";
import { db } from "@/lib/db";
import { addDays, toDay } from "@/lib/format";
import { priceList } from "@/lib/pricing";
import { mockFlights } from "@/lib/providers/mock/flights";
import { searchedFlights } from "./search-helper";
import { mockHotels } from "@/lib/providers/mock/hotels";

// Customers see what they pay, never what the supplier charges us or what we add to it.
const day = (n: number) => toDay(addDays(new Date(), n));
const search = { from: "DEL", to: "BOM", date: day(33), pax: { adults: 2, children: 0, infants: 0 }, cabin: "ECONOMY" as const };

beforeAll(async () => {
  await db.markupRule.deleteMany();
  for (const product of ["FLIGHT", "HOTEL"]) await db.markupRule.create({ data: { name: `T ${product}`, product, channel: "ALL", markupType: "PERCENT", value: 7, active: true } });
});

describe("the customer's price lines", () => {
  it("add up to the total and leave the margin's GST in the fare line", async () => {
    const f = (await searchedFlights(search)).onward[0].fares[0];
    const b = await createFlightDraft({ channel: "B2C" }, search, [f.id]);
    expect(b.markup).toBeGreaterThan(0);
    const p = customerPrice(b);
    expect(p.fare + p.addonsTotal + p.insuranceTotal + p.convenienceFee + p.gstOnFee - p.discount).toBe(b.total);
    // Fee and GST say nothing about the margin.
    expect(p.gstOnFee).toBe(Math.round(b.convenienceFee * 0.18));
    // The fare line is the price that was shown in the results (to the rounded rupee).
    const [shown] = await priceList([f], (x) => x.total, () => ({ product: "FLIGHT", channel: "B2C" }));
    expect(Math.abs(p.fare - shown)).toBeLessThanOrEqual(1);
    expect(JSON.stringify(p)).not.toContain(String(b.supplierFare));
  });

  it("send no supplier price to the checkout form", async () => {
    const q = { city: "GOA", checkIn: day(20), checkOut: day(22), rooms: [{ adults: 2, children: 0 }] };
    const h = (await mockHotels.search(q))[0];
    const room = (await mockHotels.detail(h.id, q))!.rooms[0];
    const hotel = await createHotelDraft({ channel: "B2C" }, q, h.id, room.id);
    const flight = await createFlightDraft({ channel: "B2C" }, search, [(await searchedFlights(search)).onward[0].fares[0].id]);
    for (const b of [hotel, flight]) {
      const sent = JSON.stringify(checkoutItinerary(JSON.parse(b.itinerary) as Itinerary));
      expect(sent).not.toMatch(/"(total|perNight|taxes|fromPrice|totalFrom|premium|priceIds|quote|priceChanged)"/);
      expect(sent).not.toContain(String(b.supplierFare));
    }
  });

  it("show one cancellation charge, not what the supplier was paid", () => {
    const full = { supplierPaid: 9500, supplierCharges: 3000, bookingFee: 235, insuranceKept: 500, ourFee: 100, refund: 6165, held: 10000, estimate: true, at: "x" };
    expect(customerCancelPreview(full)).toEqual({ held: 10000, charges: 3335, insuranceKept: 500, refund: 6165, estimate: true, message: undefined });
  });
});
