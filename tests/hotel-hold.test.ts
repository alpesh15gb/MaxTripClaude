// A hotel room held unpaid and paid for later, and the guest details TripJack asks for (sandbox supplier).
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { mockHotels } from "@/lib/providers/mock/hotels";
import { mockGateway, signSandboxToken } from "@/lib/payments/mock";
import { createHotelDraft, handlePaymentResult, holdHotel, releaseHotelHold, saveDetails, startCheckout } from "@/lib/booking/service";
import type { Itinerary } from "@/lib/booking/types";
import type { HotelSearch } from "@/lib/providers/types";
import { addDays, toDay } from "@/lib/format";

const day = (n: number) => toDay(addDays(new Date(), n));
const q: HotelSearch = { city: "GOA", checkIn: day(30), checkOut: day(32), rooms: [{ adults: 2, children: 0 }, { adults: 1, children: 0 }] };
const guest = (firstName: string) => ({ type: "ADULT" as const, title: "Mr", firstName, lastName: "Kumar", gender: "M" });
const travellers = [guest("Ravi"), guest("Amit"), guest("Suresh")];
const contact = { name: "Ravi Kumar", email: "ravi@example.com", phone: "9876543210" };

async function draft() {
  for (const h of await mockHotels.search(q)) {
    const room = (await mockHotels.detail(h.id, q))!.rooms.find((r) => r.refundable);
    if (room) return createHotelDraft({ channel: "B2C" }, q, h.id, room.id);
  }
  throw new Error("no refundable room");
}
const itinerary = async (id: string) => JSON.parse((await db.booking.findUniqueOrThrow({ where: { id } })).itinerary) as Extract<Itinerary, { kind: "HOTEL" }>;

beforeAll(async () => {
  await db.payment.deleteMany();
  await db.booking.deleteMany();
});

describe("hotel guests and holds", () => {
  it("asks for every guest in every room", async () => {
    const b = await draft();
    await expect(saveDetails(b.id, { travellers: travellers.slice(0, 2), contact })).rejects.toThrow(/3/);
  });

  it("needs the guests' details before a room can be held", async () => {
    const b = await draft();
    await expect(holdHotel(b.id)).rejects.toThrow(/guest/);
  });

  it("holds once, keeps the names fixed, and books the held room when it is paid", async () => {
    let b = await draft();
    b = await saveDetails(b.id, { travellers, contact });
    await holdHotel(b.id);
    expect((await itinerary(b.id)).held?.released).toBeUndefined();
    await expect(holdHotel(b.id)).rejects.toThrow(/already been held/);
    await expect(saveDetails(b.id, { travellers: [guest("Ravi"), guest("Amit"), guest("Vijay")], contact })).rejects.toThrow(/holding/);

    await startCheckout(b.id, "http://localhost:3000");
    const p = await db.payment.findFirstOrThrow({ where: { bookingId: b.id }, orderBy: { createdAt: "desc" } });
    const form = new FormData();
    form.set("x-gl-token", await signSandboxToken({ merchantTxnId: p.merchantTxnId, status: "SENT_FOR_CAPTURE", amount: p.amount, method: "CARD" }));
    await handlePaymentResult(await mockGateway.verifyCallback(form));
    expect((await db.booking.findUniqueOrThrow({ where: { id: b.id } })).status).toBe("CONFIRMED");
    await expect(releaseHotelHold(b.id)).rejects.toThrow(/paid/);
  });

  it("doesn't take payment for a hold that was given back", async () => {
    let b = await draft();
    b = await saveDetails(b.id, { travellers, contact });
    await holdHotel(b.id);
    await releaseHotelHold(b.id);
    expect((await itinerary(b.id)).held?.released).toBeTruthy();
    await expect(startCheckout(b.id, "http://localhost:3000")).rejects.toThrow(/hold/);
  });
});
