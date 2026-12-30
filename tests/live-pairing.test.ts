import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

// Live payments go only with live TripJack servers, product by product.
const jar = vi.hoisted(() => new Map<string, string>());
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (n: string) => (jar.has(n) ? { name: n, value: jar.get(n)! } : undefined),
    set: (n: string, v: string) => void jar.set(n, v),
    delete: (n: string) => void jar.delete(n),
  }),
  headers: async () => new Headers(),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

import { saveApiKeysAction } from "@/lib/admin/actions/api-keys";
import { applyStoredKeys } from "@/lib/api-keys/runtime";
import { createSession } from "@/lib/auth";
import { chargeCompany, handlePaymentResult, startCheckout } from "@/lib/booking/service";
import { db } from "@/lib/db";
import { closedProducts, modeProblem, paidButNotReal, productIsLive } from "@/lib/payments/real-money";

const LIVE_PAY = { PAYMENT_MODE: "razorpay", RAZORPAY_KEY_ID: "rzp_live_ABC123xyz", RAZORPAY_KEY_SECRET: "s" };
const FLIGHTS = { TRIPJACK_BASE_URL: "https://api.tripjack.com" };
const HOTELS = { TRIPJACK_HOTEL_BASE_URL: "https://hms.tripjack.com", TRIPJACK_HOTEL_BOOKER_URL: "https://hotel-booker.tripjack.com" };
const CABS = { TRIPJACK_CABS_BASE_URL: "https://tripjack.com" };
const TJ = { SUPPLIER_MODE: "tripjack", TRIPJACK_API_KEY: "k" };

afterEach(() => vi.unstubAllEnvs());

describe("the rule", () => {
  it("refuses live payments while every TripJack server is a test one, also when the address is empty", () => {
    expect(modeProblem("RAZORPAY", { ...LIVE_PAY, ...TJ })).toMatch(/test servers/);
    expect(modeProblem("RAZORPAY", { ...LIVE_PAY, ...TJ, TRIPJACK_BASE_URL: "https://apitest.tripjack.com" })).toMatch(/test servers/);
    expect(modeProblem("RAZORPAY", { ...LIVE_PAY, ...TJ, ...FLIGHTS })).toBeNull();
  });
  it("closes only the products still on a test server", () => {
    expect(closedProducts({ ...LIVE_PAY, ...TJ, ...FLIGHTS })).toEqual(["hotels", "cabs"]);
    expect(closedProducts({ ...LIVE_PAY, ...TJ, ...FLIGHTS, ...HOTELS, ...CABS })).toEqual([]);
    expect(closedProducts({ ...TJ, PAYMENT_MODE: "mock" })).toEqual([]);
  });
  it("needs both hotel servers", () => {
    expect(productIsLive("HOTEL", { ...TJ, TRIPJACK_HOTEL_BASE_URL: HOTELS.TRIPJACK_HOTEL_BASE_URL })).toBe(false);
    expect(productIsLive("HOTEL", { ...TJ, ...HOTELS })).toBe(true);
  });
  it("counts company money as real once the site's payments are", () => {
    expect(paidButNotReal({ provider: "WALLET" }, "HOTEL", { ...LIVE_PAY, ...TJ, ...FLIGHTS })).toBe(true);
    expect(paidButNotReal({ provider: "WALLET" }, "FLIGHT", { ...LIVE_PAY, ...TJ, ...FLIGHTS })).toBe(false);
    expect(paidButNotReal({ provider: "WALLET" }, "HOTEL", { PAYMENT_MODE: "mock" })).toBe(false);
  });
});

describe("a booking for a product on a test server", () => {
  const env = (o: Record<string, string>) => Object.entries(o).forEach(([k, v]) => vi.stubEnv(k, v));
  const make = (product: string, over = {}) =>
    db.booking.create({ data: { ref: `LP${Math.random().toString(36).slice(2, 9).toUpperCase()}`, product, channel: "B2C", status: "DRAFT", title: "t", supplier: "TRIPJACK", contactEmail: "a@a.test", travellers: '[{"type":"ADULT"}]', itinerary: JSON.stringify({ kind: product, search: {} }), total: 100, ...over } });

  it("takes no card payment", async () => {
    env({ ...LIVE_PAY, ...TJ, ...FLIGHTS });
    for (const p of ["HOTEL", "CAB"]) {
      const b = await make(p);
      await expect(startCheckout(b.id, "http://x")).rejects.toThrow(/can't be booked online right now/);
      expect(await db.payment.count({ where: { bookingId: b.id } })).toBe(0);
    }
  });

  it("takes no company money", async () => {
    env({ ...LIVE_PAY, ...TJ, ...FLIGHTS });
    const c = await db.company.create({ data: { name: "Pair", contactEmail: "p@p.test", status: "ACTIVE", billingMode: "WALLET", walletBalance: 5000 } });
    const b = await make("HOTEL", { companyId: c.id, channel: "CORPORATE" });
    await expect(chargeCompany(b.id)).rejects.toThrow(/Hotels can't be booked/);
    expect((await db.company.findUniqueOrThrow({ where: { id: c.id } })).walletBalance).toBe(5000);
  });

  it("books nothing when a real payment arrives after the servers were switched to test", async () => {
    env({ ...LIVE_PAY, ...TJ });
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 500 })));
    const b = await make("FLIGHT", { status: "PENDING_PAYMENT" });
    const pay = await db.payment.create({ data: { bookingId: b.id, provider: "RAZORPAY", test: false, merchantTxnId: `T${b.id}`, amount: 100, gid: "order_1" } });
    expect((await handlePaymentResult({ provider: "RAZORPAY", merchantTxnId: pay.merchantTxnId, gid: "order_1", status: "SUCCESS", amount: 100 })).status).toBe("CAPTURED_MISMATCH");
    expect((await db.payment.findUniqueOrThrow({ where: { id: pay.id } })).note).toMatch(/only be a test booking/);
    vi.unstubAllGlobals();
  });
});

describe("saving in admin", () => {
  beforeAll(async () => {
    const admin = await db.user.create({ data: { email: "pairing@maxtravel.test", name: "P", role: "ADMIN", totpEnabledAt: new Date(), totpSecret: "x" } });
    await createSession(admin, { mfa: true });
  });
  afterEach(async () => {
    await db.setting.deleteMany({ where: { key: { startsWith: "apikey." } } });
    await applyStoredKeys();
  });
  const save = (o: Record<string, string>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(o)) f.set(k, v);
    return saveApiKeysAction(null, f);
  };
  const saved = () => db.setting.count({ where: { key: { startsWith: "apikey." } } });

  it("refuses either side on its own and saves nothing", async () => {
    const pay = await save({ ...LIVE_PAY, ...TJ });
    expect(pay).toMatchObject({ ok: false, message: expect.stringMatching(/^Not saved\. Payments are real, but TripJack is on its test servers/) });
    const trips = await save({ ...TJ, ...FLIGHTS, PAYMENT_MODE: "mock" });
    expect(trips).toMatchObject({ ok: false, message: expect.stringMatching(/^Not saved\. TripJack makes real bookings/) });
    expect(await saved()).toBe(0);
  });
  it("leaves a key alone when the form didn't send it, and clears one sent empty", async () => {
    expect(await save({ TRIPJACK_PAY_USER_ID: "42", PHONEPE_CLIENT_ID: "C1" })).toMatchObject({ ok: true });
    expect(await save({ PHONEPE_CLIENT_ID: "" })).toMatchObject({ ok: true });
    expect((await db.setting.findMany({ where: { key: { startsWith: "apikey." } } })).map((s) => [s.key, s.value])).toEqual([["apikey.TRIPJACK_PAY_USER_ID", "42"]]);
  });
  it("saves both together and names what stays closed", async () => {
    expect(await save({ ...LIVE_PAY, ...TJ, ...FLIGHTS })).toMatchObject({ ok: true, message: expect.stringMatching(/^Saved\. Customers can't pay for hotels and cabs yet/) });
    expect(await save({ ...LIVE_PAY, ...TJ, ...FLIGHTS, ...HOTELS, ...CABS })).toMatchObject({ ok: true, message: expect.stringMatching(/in use now/) });
  });
});
