import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { retentionDays } from "@/lib/legal/retention-days";
import { applyRetention, clearEnquiries, clearTravellerIds } from "@/lib/retention";
import { analyticsId, readChoice, writeChoice } from "@/lib/site/cookie-choice";

const DAY = 86400_000;
const ago = (d: number) => new Date(Date.now() - d * DAY);
const people = JSON.stringify([{ type: "ADULT", title: "Ms", firstName: "Asha", lastName: "Rao", dob: "1990-01-01", passportNo: "Z1234567", passportExpiry: "2031-01-01" }]);
const booking = (ref: string, over: object) =>
  db.booking.create({ data: { ref, product: "FLIGHT", title: "T", travellers: people, ...over } as never });
const left = async (id: string) => JSON.parse((await db.booking.findUniqueOrThrow({ where: { id } })).travellers)[0];

describe("how long personal details are kept", () => {
  it("clears passports and birth dates only after the trip, and keeps the names", async () => {
    const old = await booking("PRV001", { status: "CONFIRMED", travelDate: ago(120), endDate: ago(110) });
    const away = await booking("PRV002", { status: "CONFIRMED", travelDate: ago(120), endDate: ago(10) });
    const future = await booking("PRV003", { status: "CONFIRMED", travelDate: ago(-20) });
    const cancelling = await booking("PRV004", { status: "CANCELLING", travelDate: ago(120), endDate: ago(110) });
    const unpaid = await booking("PRV005", { status: "PAYMENT_FAILED", travelDate: ago(-200), updatedAt: ago(100) });
    expect(await clearTravellerIds(90)).toBe(2);
    for (const b of [old, unpaid]) expect(await left(b.id)).toEqual({ type: "ADULT", title: "Ms", firstName: "Asha", lastName: "Rao" });
    for (const b of [away, future, cancelling]) expect((await left(b.id)).passportNo).toBe("Z1234567");
    expect(await clearTravellerIds(90)).toBe(0);
  });

  it("deletes enquiries nobody has touched, and nothing at all until the days are set", async () => {
    const make = (ref: string, updatedAt: Date) => db.enquiry.create({ data: { ref, kind: "TOUR", name: "A", phone: "9876543210", email: "a@b.test", details: "{}", summary: "s", updatedAt } });
    await make("MPOLD001", ago(400));
    await make("MPNEW001", ago(5));
    expect(await applyRetention()).toEqual({ ids: 0, enquiries: 0, chats: 0 });
    expect(await clearEnquiries(365)).toBe(1);
    expect(await db.enquiry.findUnique({ where: { ref: "MPNEW001" } })).not.toBeNull();
  });

  it("treats an unreadable or very short setting as not set", () => {
    for (const v of [undefined, "", "0", "7", "-90", "90 days", "99999"]) expect(retentionDays(v)).toBeNull();
    expect(retentionDays("180")).toBe(180);
  });
});

describe("the analytics question", () => {
  const store = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  };
  it("is unanswered until someone chooses, and asked again after a year", () => {
    const s = store();
    expect(readChoice(s)).toBeNull();
    writeChoice(s, "no", 1000);
    expect(readChoice(s, 2000)).toBe("no");
    expect(readChoice(s, 1000 + 366 * DAY)).toBeNull();
    s.setItem("mt_analytics_choice", "yes");
    expect(readChoice(s)).toBeNull();
  });
  it("is not asked when analytics is off", () => {
    expect(analyticsId({})).toBeNull();
    expect(analyticsId({ GA_MEASUREMENT_ID: "G-');alert(1" })).toBeNull();
    expect(analyticsId({ GA_MEASUREMENT_ID: "G-ABC1234567" })).toBe("G-ABC1234567");
  });
});
