import { describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {} }), headers: async () => new Headers() }));

const { allowLookup, contactMatches, normaliseRef, findGuestBooking } = await import("@/lib/booking/guest-access");
const { db } = await import("@/lib/db");

describe("Find a booking", () => {
  const b = { contactEmail: "Priya.Sharma@Example.com", contactPhone: "+91 98765 43210" };

  it("matches the email in any case and the mobile in any format", () => {
    expect(contactMatches(b, " priya.sharma@example.com ")).toBe(true);
    expect(contactMatches(b, "9876543210")).toBe(true);
    expect(contactMatches(b, "098765-43210")).toBe(true);
    expect(contactMatches(b, "someone@example.com")).toBe(false);
    expect(contactMatches(b, "43210")).toBe(false);
    expect(contactMatches(b, "")).toBe(false);
    expect(contactMatches({ contactEmail: null, contactPhone: null }, "9876543210")).toBe(false);
  });

  it("tidies the reference", () => {
    expect(normaliseRef(" mt-ab23 cd45 ")).toBe("MTAB23CD45");
  });

  it("stops repeated guessing from one client", () => {
    const t = 1_000_000;
    for (let i = 0; i < 8; i++) expect(allowLookup("1.2.3.4", "", t + i)).toBe(true);
    expect(allowLookup("1.2.3.4", "", t + 10)).toBe(false);
    expect(allowLookup("5.6.7.8", "", t + 10)).toBe(true);
    expect(allowLookup("1.2.3.4", "", t + 11 * 60_000)).toBe(true);
  });

  it("finds a paid booking only with the right contact, never a draft", async () => {
    const paid = await db.booking.findFirst({ where: { status: { not: "DRAFT" }, contactEmail: { not: null } } });
    if (!paid) return;
    expect((await findGuestBooking(paid.ref.toLowerCase(), paid.contactEmail!))?.id).toBe(paid.id);
    expect(await findGuestBooking(paid.ref, "nobody@example.com")).toBeNull();
    const draft = await db.booking.findFirst({ where: { status: "DRAFT", contactEmail: { not: null } } });
    if (draft) expect(await findGuestBooking(draft.ref, draft.contactEmail!)).toBeNull();
  });
});
