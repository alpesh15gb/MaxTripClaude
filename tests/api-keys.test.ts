import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { checkKeys, mask, tripjackUrlOk } from "@/lib/api-keys/defs";
import { inUseText } from "@/lib/payments/real-money";
import { applyStoredKeys, keyStatus, openKey, saveKeys, sealKey } from "@/lib/api-keys/runtime";

describe("API keys in admin Settings", () => {
  afterAll(async () => {
    await db.setting.deleteMany({ where: { key: { startsWith: "apikey." } } });
    await applyStoredKeys();
  });

  it("only sends the TripJack key to TripJack's own https hosts", () => {
    expect(tripjackUrlOk("https://api.tripjack.com")).toBe(true);
    expect(tripjackUrlOk("https://apitest-hms.tripjack.com/")).toBe(true);
    expect(tripjackUrlOk("http://api.tripjack.com")).toBe(false);
    expect(tripjackUrlOk("https://tripjack.com.evil.io")).toBe(false);
    expect(tripjackUrlOk("https://user:pw@api.tripjack.com")).toBe(false);
  });

  it("names what customers pay with, not just which keys are saved", () => {
    const keys = { RAZORPAY_KEY_ID: "rzp_live_abcdef", RAZORPAY_KEY_SECRET: "s", PHONEPE_ENV: "sandbox", PHONEPE_CLIENT_ID: "a", PHONEPE_CLIENT_VERSION: "1", PHONEPE_CLIENT_SECRET: "s" };
    expect(inUseText({ ...keys, PAYMENT_MODE: "razorpay" })).toBe("Customers now pay with Razorpay (live mode).");
    expect(inUseText({ ...keys, PAYMENT_MODE: "phonepe" })).toBe("Customers now pay with PhonePe (test mode).");
    expect(inUseText({ PAYMENT_MODE: "phonepe" })).toBe("Customers can't pay now.");
  });

  it("checks the form: blank secret keeps, blank plain field clears, bad values are refused", () => {
    const r = checkKeys({
      RAZORPAY_KEY_ID: { value: " rzp_test_ABC123xyz " },
      RAZORPAY_KEY_SECRET: { value: "" },
      TRIPJACK_PAY_USER_ID: { value: "" },
      TRIPJACK_BASE_URL: { value: "https://api.tripjack.com/" },
      PAYMENT_MODE: { value: "razorpay" },
    });
    expect(r).toEqual({ ok: true, changes: { RAZORPAY_KEY_ID: "rzp_test_ABC123xyz", TRIPJACK_PAY_USER_ID: null, TRIPJACK_BASE_URL: "https://api.tripjack.com", PAYMENT_MODE: "razorpay" } });
    const bad = checkKeys({ RAZORPAY_KEY_ID: { value: "abc" }, TRIPJACK_BASE_URL: { value: "https://example.com" }, PAYMENT_MODE: { value: "free" } });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(Object.keys(bad.errors).sort()).toEqual(["PAYMENT_MODE", "RAZORPAY_KEY_ID", "TRIPJACK_BASE_URL"]);
  });

  it("encrypts secrets and masks them", () => {
    const sealed = sealKey("super-secret-value-1234");
    expect(sealed).not.toContain("super-secret");
    expect(openKey(sealed)).toBe("super-secret-value-1234");
    expect(mask("super-secret-value-1234")).toBe("••••••••1234");
  });

  it("lays saved keys over the environment and falls back when cleared", async () => {
    const before = process.env.TRIPJACK_API_KEY;
    await saveKeys({ TRIPJACK_API_KEY: "tj-key-from-admin-9876", TRIPJACK_PAY_USER_ID: "12345" });
    const row = await db.setting.findUnique({ where: { key: "apikey.TRIPJACK_API_KEY" } });
    expect(row?.value.startsWith("enc1.")).toBe(true);
    expect(process.env.TRIPJACK_API_KEY).toBe("tj-key-from-admin-9876");
    const status = await keyStatus();
    const k = status.find((s) => s.name === "TRIPJACK_API_KEY")!;
    expect(k).toMatchObject({ source: "saved", display: "••••••••9876" });
    expect(JSON.stringify(status)).not.toContain("tj-key-from-admin");
    await saveKeys({ TRIPJACK_API_KEY: null, TRIPJACK_PAY_USER_ID: null });
    expect(process.env.TRIPJACK_API_KEY).toBe(before);
  });
});
