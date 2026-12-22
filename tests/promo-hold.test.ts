import { beforeEach, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-real-ip": "203.0.113.77" }),
  cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }),
}));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); } }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<typeof import("@/lib/auth")>()), currentUser: async () => ({ id: "a", role: "ADMIN" }) }));

import { submitCheckoutAction } from "@/app/actions/booking";
import { db } from "@/lib/db";
import { resetRateLimits } from "@/lib/rate-limit";

beforeEach(() => resetRateLimits());

it("lets one address start only so many checkouts that hold a promo code", async () => {
  const tries: string[] = [];
  for (let i = 0; i < 12; i++) {
    const b = await db.booking.create({ data: { ref: `HOLD${i}${Date.now() % 1e6}`, product: "FLIGHT", channel: "B2C", status: "DRAFT", title: "t", itinerary: "{}", promoCode: "ANY" } });
    const fd = new FormData();
    fd.set("bookingId", b.id);
    fd.set("payload", "not json");
    tries.push((await submitCheckoutAction(undefined, fd))?.error ?? "");
  }
  expect(tries.filter((e) => e.includes("a lot of tries")).length).toBe(2);
});
