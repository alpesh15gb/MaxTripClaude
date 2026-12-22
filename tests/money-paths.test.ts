import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => new Map<string, string>());
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (n: string) => (jar.has(n) ? { name: n, value: jar.get(n)! } : undefined),
    set: (n: string, v: string) => void jar.set(n, v),
    delete: (n: string) => void jar.delete(n),
  }),
  headers: async () => new Headers({ host: "evil.example", "x-forwarded-host": "evil.example" }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

import { NextRequest } from "next/server";
import { POST as callback } from "@/app/api/payments/callback/route";
import { POST as webhook } from "@/app/api/payments/webhook/route";
import { GET as places } from "@/app/api/cabs/places/route";
import { markRefundDoneAction, retrySupplierAction } from "@/lib/admin/actions/bookings";
import { createSession } from "@/lib/auth";
import { cancelBooking, cancellationOf, progressCancellations } from "@/lib/booking/cancellation";
import { ensureInvoiceNo } from "@/lib/booking/invoice";
import { refundMoney } from "@/lib/booking/refunds";
import { checkedSearch } from "@/lib/booking/search-schema";
import { applyPromo, approveBooking, chargeCompany, createCabDraft, createFlightDraft, createHotelDraft, createInsuranceDraft, fulfill, handlePaymentResult, saveDetails, startCheckout, type Actor } from "@/lib/booking/service";
import { approvalScope } from "@/lib/corporate/data";
import { db } from "@/lib/db";
import { addressList, sendMail } from "@/lib/email";
import { isEmailAddress } from "@/lib/email-address";
import { addDays, toDay } from "@/lib/format";
import type { CallbackResult } from "@/lib/payments";
import { mockGateway } from "@/lib/payments/mock";
import { gstRateFrom } from "@/lib/pricing";
import { mockFlights } from "@/lib/providers/mock/flights";
import { searchedFlights } from "./search-helper";
import { SupplierError, type FlightSearch } from "@/lib/providers/types";
import { resetSearchLimits, takePlaceLookup } from "@/lib/search/limit";
import { publicOrigin } from "@/lib/site/url";

const day = (n: number) => toDay(addDays(new Date(), n));
const flight = (over: Partial<FlightSearch> = {}): FlightSearch => ({ from: "DEL", to: "BOM", date: day(24), pax: { adults: 1, children: 0, infants: 0 }, cabin: "ECONOMY", ...over });
const contact = { name: "Meera Shah", email: "meera@example.com", phone: "9876543210" };
const traveller = { type: "ADULT" as const, title: "Ms", firstName: "Meera", lastName: "Shah", gender: "F" };
const fareId = async (s: FlightSearch) => (await searchedFlights(s)).onward[0].fares[0].id;

async function draft(actor: Actor = { channel: "B2C" }, email = contact.email, s = flight()) {
  const b = await createFlightDraft(actor, s, [await fareId(s)]);
  return saveDetails(b.id, { travellers: [traveller], contact: { ...contact, email } });
}
const latest = (bookingId: string) => db.payment.findFirstOrThrow({ where: { bookingId }, orderBy: { createdAt: "desc" } });
const booking = (id: string) => db.booking.findUniqueOrThrow({ where: { id } });
const paid = (p: { merchantTxnId: string; amount: number }): CallbackResult => ({ provider: "MOCK", merchantTxnId: p.merchantTxnId, gid: `SBX${p.merchantTxnId}`, status: "SUCCESS", amount: p.amount });
async function confirmed(email?: string) {
  const b = await draft(undefined, email);
  await startCheckout(b.id, "http://x");
  await handlePaymentResult(paid(await latest(b.id)));
  return booking(b.id);
}
const fd = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};

let n = 0;
async function company(balance: number, approvalMode = "NEVER", billingMode = "WALLET") {
  const c = await db.company.create({
    data: { name: `Money Co ${++n}`, contactEmail: `m${n}@money.corp`, status: "ACTIVE", billingMode, walletBalance: balance, creditLimit: balance, policy: { create: { maxCabin: "BUSINESS", minAdvanceDays: 0, approvalMode } } },
  });
  const user = (role: string) => db.user.create({ data: { email: `${role.toLowerCase()}${n}@money.corp`, name: role, passwordHash: "x", role, companyId: c.id } });
  const [emp, admin] = [await user("CORP_TRAVELLER"), await user("CORP_ADMIN")];
  return { c, emp, admin, as: (u: { id: string }): Actor => ({ channel: "CORPORATE", companyId: c.id, userId: u.id, travellerUserId: u.id }) };
}
const promo = (code: string, over: object = {}) =>
  db.promoCode.create({ data: { code, title: code, description: "", discountType: "FLAT", value: 200, products: "FLIGHT", channel: "ALL", validFrom: new Date("2020-01-01"), perUserLimit: 1, ...over } });
const used = async (code: string) => (await db.promoCode.findUniqueOrThrow({ where: { code } })).usedCount;

beforeAll(async () => {
  const admin = await db.user.create({ data: { email: "money-admin@maxtravel.test", name: "Money Admin", passwordHash: "x", role: "ADMIN" } });
  await createSession(admin, { mfa: true });
});
beforeEach(() => resetSearchLimits());
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("refunds", () => {
  it("sends a refund once when two are asked for at the same moment", async () => {
    const b = await confirmed();
    const spy = vi.spyOn(mockGateway, "refund");
    await Promise.all([refundMoney(b.id, "a"), refundMoney(b.id, "b"), refundMoney(b.id, "c")]);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(await latest(b.id)).toMatchObject({ status: "REFUNDED", refunded: b.total, refundingAt: null });
  });

  it("never sends a refund again when the gateway gave no clear answer", async () => {
    const b = await confirmed();
    const spy = vi.spyOn(mockGateway, "refund").mockRejectedValueOnce(new Error("timeout"));
    expect((await refundMoney(b.id, "a")).failed).toBe(b.total);
    expect((await refundMoney(b.id, "again")).failed).toBe(b.total);
    expect(spy).toHaveBeenCalledTimes(1);
    const p = await latest(b.id);
    expect(p).toMatchObject({ status: "SUCCESS", refunded: 0 });
    expect(p.refundError).toMatch(/no clear answer/);
    // Staff look it up at the gateway and close it.
    await db.booking.update({ where: { id: b.id }, data: { status: "FAILED" } });
    expect((await markRefundDoneAction(null as never, fd({ id: b.id })))?.ok).toBe(true);
    expect(await latest(b.id)).toMatchObject({ status: "REFUNDED", refunded: b.total, refundingAt: null });
  });

  it("can send a clearly refused refund again", async () => {
    const b = await confirmed();
    const spy = vi.spyOn(mockGateway, "refund").mockResolvedValueOnce({ ok: false, raw: {} });
    expect((await refundMoney(b.id, "a")).failed).toBe(b.total);
    expect((await refundMoney(b.id, "again")).refunded).toBe(b.total);
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("returns company wallet money once, with one ledger row", async () => {
    const { c, emp, as } = await company(100000);
    const b = await draft(as(emp));
    expect((await startCheckout(b.id, "http://x")).kind).toBe("confirmed");
    const outs = await Promise.all([refundMoney(b.id, "a"), refundMoney(b.id, "b")]);
    expect(outs.reduce((s, o) => s + o.refunded, 0)).toBe(b.total);
    expect((await db.company.findUniqueOrThrow({ where: { id: c.id } })).walletBalance).toBe(100000);
    expect(await db.walletTxn.count({ where: { bookingId: b.id, type: "REFUND" } })).toBe(1);
  });

  it("really pays the wallet back when staff press Mark refund done", async () => {
    const { c, emp, as } = await company(100000);
    const b = await draft(as(emp));
    await startCheckout(b.id, "http://x");
    await db.booking.update({ where: { id: b.id }, data: { status: "FAILED" } });
    await markRefundDoneAction(null as never, fd({ id: b.id }));
    expect((await db.company.findUniqueOrThrow({ where: { id: c.id } })).walletBalance).toBe(100000);
    expect((await latest(b.id)).status).toBe("REFUNDED");
  });

  it("marks only the refund that failed on a cancelled booking, and only once", async () => {
    const b = await confirmed();
    vi.spyOn(mockGateway, "refund").mockResolvedValue({ ok: false, raw: {} });
    await cancelBooking(b.id, { refundOverride: 700 });
    await progressCancellations();
    expect((await booking(b.id)).status).toBe("CANCELLED");
    await markRefundDoneAction(null as never, fd({ id: b.id }));
    await markRefundDoneAction(null as never, fd({ id: b.id }));
    expect(await latest(b.id)).toMatchObject({ status: "SUCCESS", refunded: 700, refundError: null });
  });
});

describe("cancelling", () => {
  it("asks the supplier once and refunds once when it is pressed twice", async () => {
    const b = await confirmed();
    const cancel = vi.spyOn(mockFlights, "cancel");
    const refund = vi.spyOn(mockGateway, "refund");
    const r = await Promise.allSettled([cancelBooking(b.id, { refundOverride: 700 }), cancelBooking(b.id, { refundOverride: 700 })]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(cancel).toHaveBeenCalledTimes(1);
    await Promise.all([progressCancellations(), progressCancellations()]);
    expect(refund).toHaveBeenCalledTimes(1);
    expect((await booking(b.id)).status).toBe("CANCELLED");
  });

  it("stays confirmed when the supplier can't be reached", async () => {
    const b = await confirmed();
    vi.spyOn(mockFlights, "cancel").mockRejectedValueOnce(new SupplierError("slow", "TIMEOUT"));
    await expect(cancelBooking(b.id)).rejects.toThrow();
    const now = await booking(b.id);
    expect(now.status).toBe("CONFIRMED");
    expect(cancellationOf(now)?.state).toBe("QUOTED");
  });
});

describe("invoice numbers and booking with the supplier", () => {
  it("gives every booking its own number, once", async () => {
    const list = [];
    for (let i = 0; i < 6; i++) list.push(await draft());
    const nos = await Promise.all([...list, ...list].map((b) => ensureInvoiceNo(b.id)));
    expect(new Set(nos).size).toBe(6);
    const seq = [...new Set(nos)].map((x) => Number(x.split("/")[2])).sort((a, b) => a - b);
    expect(seq[5] - seq[0]).toBe(5); // none skipped
  });

  it("never asks the supplier for a booking whose money isn't there", async () => {
    const book = vi.spyOn(mockFlights, "book");
    const b = await draft();
    await expect(fulfill(b.id)).rejects.toThrow(/isn't waiting/);
    await db.booking.update({ where: { id: b.id }, data: { status: "PENDING_PAYMENT" } });
    await expect(fulfill(b.id)).rejects.toThrow(/doesn't cover/);
    await db.payment.create({ data: { bookingId: b.id, provider: "MOCK", merchantTxnId: `T${b.id}`, amount: b.total, refunded: 500, status: "SUCCESS" } });
    await db.booking.update({ where: { id: b.id }, data: { status: "FAILED" } });
    expect((await retrySupplierAction(null as never, fd({ id: b.id })))?.ok).toBe(false);
    expect(book).not.toHaveBeenCalled();
  });
});

describe("prices come from us, not the browser", () => {
  it("refuses searches our forms can't make", () => {
    const f = flight();
    expect(checkedSearch("FLIGHT", f)).toEqual(f);
    for (const pax of [{ adults: 0, children: 0, infants: 0 }, { adults: -1, children: 2, infants: 0 }, { adults: 1.5, children: 0, infants: 0 }, { adults: 5, children: 5, infants: 0 }, { adults: 1, children: 0, infants: 2 }]) expect(checkedSearch("FLIGHT", { ...f, pax })).toBeNull();
    for (const over of [{ to: "DEL" }, { date: "2027-02-30" }, { date: day(-5) }, { returnDate: day(3) }, { cabin: "CARGO" }]) expect(checkedSearch("FLIGHT", { ...f, ...over })).toBeNull();
    const cab = { tripType: "HOURLY", from: "Delhi", date: day(5), time: "10:00" };
    expect(checkedSearch("CAB", { ...cab, hours: 8 })).not.toBeNull();
    for (const hours of [0, -4, undefined]) expect(checkedSearch("CAB", { ...cab, hours })).toBeNull();
    const ins = { tripType: "INTERNATIONAL", destination: "Europe", startDate: day(10), endDate: day(15), travellers: 1, ages: [30] };
    expect(checkedSearch("INSURANCE", ins)).not.toBeNull();
    for (const over of [{ ages: [] }, { ages: [30, 30] }, { ages: [-1] }, { endDate: day(9) }]) expect(checkedSearch("INSURANCE", { ...ins, ...over })).toBeNull();
    const hotel = { city: "goa", checkIn: day(10), checkOut: day(12), rooms: [{ adults: 2, children: 0 }] };
    expect(checkedSearch("HOTEL", hotel)).not.toBeNull();
    for (const over of [{ rooms: [] }, { checkOut: day(10) }, { rooms: [{ adults: 0, children: 0 }] }]) expect(checkedSearch("HOTEL", { ...hotel, ...over })).toBeNull();
    expect(checkedSearch("FLIGHT", "{not json")).toBeNull();
  });

  it("refuses a changed price id and one quoted for another search", async () => {
    const s = flight();
    const id = await fareId(s);
    const [ref, sig] = id.split(".");
    const forged = Buffer.from(Buffer.from(ref, "base64url").toString().replace(/1/, "0")).toString("base64url");
    await expect(createFlightDraft({ channel: "B2C" }, s, [`${forged}.${sig}`])).rejects.toThrow();
    await expect(createFlightDraft({ channel: "B2C" }, s, [ref])).rejects.toThrow();
    for (const other of [flight({ pax: { adults: 2, children: 0, infants: 0 } }), flight({ date: day(60) }), flight({ returnDate: day(30) })]) {
      await expect(createFlightDraft({ channel: "B2C" }, other, [id])).rejects.toThrow(/fare/);
    }
    await expect(createFlightDraft({ channel: "B2C" }, s, [])).rejects.toThrow();
  });

  it("refuses a room from another city and any price that isn't above zero", async () => {
    const h = { city: "goa", checkIn: day(10), checkOut: day(12), rooms: [{ adults: 2, children: 0 }] };
    await expect(createHotelDraft({ channel: "B2C" }, h, "mumbai-1", "x")).rejects.toThrow();
    const { mockCabs } = await import("@/lib/providers/mock/cabs-insurance");
    const cab = { tripType: "ONEWAY" as const, from: "Delhi", to: "Agra", date: day(5), time: "10:00" };
    const o = (await mockCabs.search(cab))[0];
    for (const total of [0, -10, NaN]) {
      vi.spyOn(mockCabs, "search").mockResolvedValue([{ ...o, total }]);
      await expect(createCabDraft({ channel: "B2C" }, cab, o.id)).rejects.toThrow(/valid price/);
    }
  });

  it("prices a policy again from the travellers' dates of birth", async () => {
    const s = { tripType: "INTERNATIONAL" as const, destination: "Europe", startDate: day(40), endDate: day(49), travellers: 1, ages: [25] };
    const b = await createInsuranceDraft({ channel: "B2C" }, s, "GOLD_PLUS");
    const old = { ...traveller, dob: toDay(addDays(new Date(), -68 * 365.25)), passportNo: "Z1234567" };
    await expect(saveDetails(b.id, { travellers: [old], contact })).rejects.toThrow(/costs/);
    const now = await booking(b.id);
    expect(now.total).toBeGreaterThan(b.total);
    expect(JSON.parse(now.itinerary).search.ages[0]).toBeGreaterThanOrEqual(67);
    expect((await saveDetails(b.id, { travellers: [old], contact })).total).toBe(now.total); // seen and accepted
  });

  it("wants exactly the travellers that were priced", async () => {
    const s = flight({ pax: { adults: 1, children: 1, infants: 0 } });
    const b = await createFlightDraft({ channel: "B2C" }, s, [await fareId(s)]);
    const child = { ...traveller, type: "CHILD" as const, title: "Master", firstName: "Om", dob: day(-6 * 365) };
    await expect(saveDetails(b.id, { travellers: [traveller, child, { ...traveller, firstName: "Extra" }], contact })).rejects.toThrow(/priced for 2/);
    await expect(saveDetails(b.id, { travellers: [traveller, { ...traveller, firstName: "Grown" }], contact })).rejects.toThrow(/don't match/);
    await expect(saveDetails(b.id, { travellers: [traveller, { ...child, dob: day(-30 * 365) }], contact })).rejects.toThrow(/2 to 11/);
    await saveDetails(b.id, { travellers: [traveller, child], contact });
  });
});

describe("approvals", () => {
  it("lets nobody approve their own trip, and doesn't list it for them", async () => {
    const { c, emp, admin, as } = await company(500000, "ALWAYS");
    const own = await draft(as(admin));
    expect((await startCheckout(own.id, "http://x")).kind).toBe("approval");
    await expect(approveBooking(own.id, admin.id)).rejects.toThrow(/can't approve/);
    const theirs = await draft(as(emp));
    await startCheckout(theirs.id, "http://x");
    const listed = await db.booking.findMany({ where: approvalScope({ ...admin, companyId: c.id } as never) });
    expect(listed.map((b) => b.id)).toEqual([theirs.id]);
    expect((await approveBooking(theirs.id, admin.id)).kind).toBe("confirmed");
  });

  it("needs a new approval when the price or the travellers change", async () => {
    const { emp, admin, as } = await company(500000, "ALWAYS", "CARD");
    const b = await draft(as(emp));
    await startCheckout(b.id, "http://x");
    await approveBooking(b.id, admin.id);
    await saveDetails(b.id, { travellers: [traveller], contact: { ...contact, phone: "9876500000" } });
    expect((await booking(b.id)).approvedAt).not.toBeNull(); // a new phone number changes nothing
    await saveDetails(b.id, { travellers: [{ ...traveller, firstName: "Other" }], contact });
    expect((await booking(b.id)).approvedAt).toBeNull();
    await expect(chargeCompany(b.id)).rejects.toThrow(/needs approval/);
  });
});

describe("promo codes", () => {
  it("can't be used past the limit by paying for several bookings at once", async () => {
    await promo("LASTONE", { usageLimit: 1, perUserLimit: 5 });
    const a = await draft(undefined, "a@promo.test");
    const b = await draft(undefined, "b@promo.test");
    await applyPromo(a.id, "LASTONE");
    const withCode = await applyPromo(b.id, "LASTONE");
    await startCheckout(a.id, "http://x");
    expect(await used("LASTONE")).toBe(1);
    await expect(startCheckout(b.id, "http://x")).rejects.toThrow(/LASTONE was removed/);
    expect(await booking(b.id)).toMatchObject({ promoCode: null, discount: 0, total: withCode.total + 200 });
    expect((await startCheckout(b.id, "http://x")).kind).toBe("redirect");
    // A payment that fails gives the code back.
    await handlePaymentResult({ ...paid(await latest(a.id)), status: "FAILED" });
    expect(await used("LASTONE")).toBe(0);
  });

  it("refunds a second payment that used a one-per-person code twice", async () => {
    await promo("ONCE");
    const a = await draft(undefined, "once@promo.test");
    const b = await draft(undefined, "once@promo.test");
    await applyPromo(a.id, "ONCE");
    await applyPromo(b.id, "ONCE");
    await startCheckout(a.id, "http://x");
    await startCheckout(b.id, "http://x");
    expect((await handlePaymentResult(paid(await latest(a.id)))).status).toBe("SUCCESS");
    expect((await handlePaymentResult(paid(await latest(b.id)))).status).toBe("CAPTURED_MISMATCH");
    expect((await latest(b.id)).status).toBe("REFUNDED");
    expect(await used("ONCE")).toBe(1);
  });

  it("gives the code back when the supplier says no", async () => {
    await promo("GIVEBACK");
    const a = await draft(undefined, "back@promo.test");
    await applyPromo(a.id, "GIVEBACK");
    await startCheckout(a.id, "http://x");
    vi.spyOn(mockFlights, "book").mockRejectedValueOnce(new SupplierError("Sold out", "FARE_UNAVAILABLE"));
    await handlePaymentResult(paid(await latest(a.id)));
    expect((await booking(a.id)).status).toBe("FAILED");
    expect(await used("GIVEBACK")).toBe(0);
  });
});

describe("smaller items", () => {
  it("accepts one plain email address only", async () => {
    for (const ok of ["a@b.co", "first.last+trip@mail.example.in"]) expect(isEmailAddress(ok)).toBe(true);
    for (const bad of ["a@b.co,victim@x.org", "a@b.co;c@d.co", "A <a@b.co>", "a@b", "a@@b.co", "a@b.co\nBcc: c@d.co", "a b@c.co", ""]) expect(isEmailAddress(bad)).toBe(false);
    expect((await sendMail("a@b.co,victim@x.org", "s", "h", "t")).sent).toBe(false);
    expect(addressList("a@x.in, Desk <b@x.in>")).toEqual(["a@x.in", "b@x.in"]);
  });

  it("limits address lookups per visitor", async () => {
    const v = { keys: [["v:one", 20]] as [string, number][] };
    for (let i = 0; i < 60; i++) expect(takePlaceLookup(v, 1000)).toBe(true);
    expect(takePlaceLookup(v, 1000)).toBe(false);
    expect(takePlaceLookup(v, 62_000)).toBe(true);
    expect((await places(new NextRequest("http://x/api/cabs/places?q=delhi"))).status).toBe(200);
  });

  it("sends shoppers back to the configured address in production, whatever the request claims", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("APP_URL", "https://maxtravel.in/");
    expect(publicOrigin(() => "https://evil.example")).toBe("https://maxtravel.in");
    vi.stubEnv("APP_URL", "");
    vi.stubEnv("VERCEL_URL", "");
    expect(publicOrigin(() => "https://evil.example")).toBe("https://maxtravel.in");
  });

  it("refuses oversized payment messages", async () => {
    const big = "x".repeat(600 * 1024);
    const req = (url: string) => new Request(url, { method: "POST", body: big, headers: { "content-type": "application/x-www-form-urlencoded" } });
    expect((await webhook(req("http://x/api/payments/webhook"))).status).toBe(413);
    expect((await callback(req("http://x/api/payments/callback"))).status).toBe(303);
  });

  it("takes a GST rate of 0 as 0", () => {
    expect([gstRateFrom("0"), gstRateFrom("5"), gstRateFrom(""), gstRateFrom(undefined), gstRateFrom("abc")]).toEqual([0, 5, 18, 18, 18]);
  });
});
