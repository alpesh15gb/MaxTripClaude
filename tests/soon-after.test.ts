import { createHash } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { parseFareRules } from "@/lib/providers/tripjack/fare-rules";
import { selfCancelBlocker } from "@/lib/booking/cancellation";
import { checkinOpen, checkinUrl } from "@/lib/booking/checkin";
import { parseRouteSlug, routeSlug } from "@/lib/site/routes";
import { indianMobile } from "@/lib/messaging";

describe("fare rules", () => {
  it("reads cancellation and date change slabs, cheapest window labels included", () => {
    const r = parseFareRules({
      fareRule: {
        HYD_DEL: {
          fr: {
            CANCELLATION: { DEFAULT: { amount: 3500, additionalFee: 300, policyInfo: "Fee per pax__nls__<b>non refundable</b> taxes", st: "4", et: "72" } },
            DATECHANGE: { DEFAULT: { amount: "2,999", st: "72", et: "8760" } },
          },
        },
      },
    });
    expect(r.routes).toHaveLength(1);
    expect(r.routes[0].route).toBe("HYD-DEL");
    const [cancel, change] = r.routes[0].items;
    expect(cancel).toMatchObject({ kind: "CANCELLATION", amount: 3500, fee: 300, window: "Between 4 hours and 3 days before departure" });
    expect(cancel.text).toBe("Fee per pax\nnon refundable taxes");
    expect(change).toMatchObject({ kind: "DATE_CHANGE", amount: 2999, window: "More than 3 days before departure" });
  });

  it("says so when the airline sends nothing", () => {
    expect(parseFareRules({}).routes).toEqual([]);
    expect(parseFareRules(null).note).toMatch(/didn't send/);
  });
});

describe("customer self-service", () => {
  it("stops online flight cancellation within 4 hours of departure", () => {
    const soon = new Date(Date.now() + 2 * 3600_000);
    const later = new Date(Date.now() + 48 * 3600_000);
    expect(selfCancelBlocker({ status: "CONFIRMED", product: "FLIGHT", travelDate: soon })).toMatch(/4 hours/);
    expect(selfCancelBlocker({ status: "CONFIRMED", product: "FLIGHT", travelDate: later })).toBeNull();
    expect(selfCancelBlocker({ status: "CONFIRMED", product: "HOTEL", travelDate: soon })).toBeNull();
  });

  it("offers web check-in only for checked airlines, from 48 hours to 1 hour before", () => {
    expect(checkinUrl("6e")).toMatch(/^https:\/\/www\.goindigo\.in\//);
    expect(checkinUrl("SG")).toBeNull();
    const now = Date.parse("2027-01-10T10:00:00Z");
    expect(checkinOpen("2027-01-11T10:00:00Z", now)).toBe(true);
    expect(checkinOpen("2027-01-13T10:00:00Z", now)).toBe(false);
    expect(checkinOpen("2027-01-10T10:30:00Z", now)).toBe(false);
  });

  it("round-trips route page slugs", () => {
    const s = routeSlug("HYD", "DEL");
    expect(s).toBe("hyderabad-to-new-delhi");
    expect(parseRouteSlug(s)).toEqual({ from: "HYD", to: "DEL" });
    expect(parseRouteSlug("nowhere-to-anywhere")).toBeNull();
  });

  it("reads Indian mobile numbers however they're typed", () => {
    expect(indianMobile("+91 98765 43210")).toBe("9876543210");
    expect(indianMobile("09876543210")).toBe("9876543210");
    expect(indianMobile("12345")).toBeNull();
    expect(indianMobile("5876543210")).toBeNull();
  });
});

describe("password reset", () => {
  it("works once with a fresh token and never again", async () => {
    const { db } = await import("@/lib/db");
    const { resetPassword } = await import("@/lib/password-reset");
    const { signInWithPassword } = await import("@/lib/auth");
    const email = "reset-test@example.com";
    await db.user.deleteMany({ where: { email } });
    const u = await db.user.create({ data: { email, name: "Reset Test", role: "CUSTOMER" } });
    const token = "a".repeat(43);
    await db.passwordReset.create({ data: { tokenHash: createHash("sha256").update(token).digest("hex"), userId: u.id, expiresAt: new Date(Date.now() + 600_000) } });
    expect((await resetPassword(token, "short")).ok).toBe(false);
    expect((await resetPassword(token, "new-password-1")).ok).toBe(true);
    expect((await signInWithPassword(email, "new-password-1")).user?.id).toBe(u.id);
    expect((await resetPassword(token, "another-pass-2")).ok).toBe(false);
  });
});

describe("saved travellers", () => {
  it("keeps one entry per name and updates it", async () => {
    const { db } = await import("@/lib/db");
    const { saveTravellers, savedTravellers, deleteSavedTraveller } = await import("@/lib/saved-travellers");
    const email = "saved-test@example.com";
    await db.user.deleteMany({ where: { email } });
    const u = await db.user.create({ data: { email, name: "Saved Test", role: "CUSTOMER" } });
    const t = { title: "Mr", firstName: "Ravi", lastName: "Kumar", type: "ADULT" as const };
    await saveTravellers(u.id, [t, { ...t, title: "Ms", firstName: "Asha" }]);
    await saveTravellers(u.id, [{ ...t, firstName: " ravi ", dob: "1990-01-02" }]);
    const list = await savedTravellers(u.id);
    expect(list).toHaveLength(2);
    expect(list.find((p) => p.firstName.trim().toLowerCase() === "ravi")?.dob).toBe("1990-01-02");
    await deleteSavedTraveller(u.id, list[0].id);
    expect(await savedTravellers(u.id)).toHaveLength(1);
  });
});

describe("sign-in by mobile code", () => {
  const env = { ...process.env };
  beforeAll(() => {
    process.env.SMS_PROVIDER = "log";
    process.env.OTP_LOGIN = "on";
  });
  afterAll(() => {
    process.env = env;
  });

  it("sends a code to the account's number and signs in once with it", async () => {
    const { db } = await import("@/lib/db");
    const { requestLoginOtp, verifyLoginOtp } = await import("@/lib/otp-login");
    const email = "otp-test@example.com";
    await db.authThrottle.deleteMany();
    await db.otpCode.deleteMany();
    await db.user.deleteMany({ where: { email } });
    await db.user.create({ data: { email, name: "Otp Test", role: "CUSTOMER", phone: "9123456780", phoneVerifiedAt: new Date() } });
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const r = await requestLoginOtp("+91 91234 56780");
    expect(r).toEqual({ ok: true, mobile: "9123456780" });
    const code = (log.mock.calls.find((c) => String(c[0]).startsWith("[sms]"))?.[1] as { otp: string }).otp;
    log.mockRestore();
    expect(code).toMatch(/^\d{6}$/);
    expect((await requestLoginOtp("9123456780")).ok).toBe(false); // too soon to resend
    const wrong = code === "000000" ? "111111" : "000000";
    expect((await verifyLoginOtp("9123456780", wrong)).user).toBeUndefined();
    const ok = await verifyLoginOtp("9123456780", code);
    expect(ok.user?.email).toBe(email);
    expect((await verifyLoginOtp("9123456780", code)).user).toBeUndefined();
  });

  it("answers the same for a number with no account and sends nothing", async () => {
    const { db } = await import("@/lib/db");
    const { requestLoginOtp } = await import("@/lib/otp-login");
    const r = await requestLoginOtp("9000000001");
    expect(r.ok).toBe(true);
    expect(await db.otpCode.count({ where: { phone: "9000000001" } })).toBe(0);
  });
});
