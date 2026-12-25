import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => new Map<string, string>());
const mail = vi.hoisted(() => ({ sent: [] as { to: string[]; subject: string; text: string }[], broken: false }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (n: string) => (jar.has(n) ? { name: n, value: jar.get(n)! } : undefined),
    set: (n: string, v: string) => void jar.set(n, v),
    delete: (n: string) => void jar.delete(n),
  }),
  headers: async () => new Headers({ host: "localhost" }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("nodemailer", () => ({
  default: {
    createTransport: () => ({
      sendMail: async (m: { to: string[]; subject: string; text: string }) => {
        if (mail.broken) throw new Error("mail server is down");
        mail.sent.push(m);
      },
    }),
  },
}));

import { NextRequest } from "next/server";
import { POST as callback } from "@/app/api/payments/callback/route";
import { decideApprovalAction } from "@/app/corporate/_actions/approvals";
import { cancelBookingAction, markRefundDoneAction } from "@/lib/admin/actions/bookings";
import { bookingWhere, navCounts } from "@/lib/admin/queries";
import { createSession } from "@/lib/auth";
import { askForApproval } from "@/lib/booking/approval-mail";
import { progressCancellations, selfCancelBlocker } from "@/lib/booking/cancellation";
import { approveBooking, createFlightDraft, handlePaymentResult, paymentFingerprint, recheckOpenPayments, renewForRetry, saveDetails, startCheckout, type Actor } from "@/lib/booking/service";
import { startsAt, tooLate } from "@/lib/booking/trip-time";
import { has } from "@/lib/contains";
import { db } from "@/lib/db";
import { mailHealth } from "@/lib/email";
import { createEnquiry } from "@/lib/enquiry";
import { envNumber } from "@/lib/env-number";
import { addDays, toDay } from "@/lib/format";
import { mockGateway } from "@/lib/payments/mock";
import { razorpay } from "@/lib/payments/razorpay";
import type { FlightSearch } from "@/lib/providers/types";
import { hotelSearchQuery, parseHotelSearch } from "@/lib/search-params";
import { searchedFlights } from "./search-helper";

const day = (n: number) => toDay(addDays(new Date(), n));
const q: FlightSearch = { from: "DEL", to: "BOM", date: day(31), pax: { adults: 1, children: 0, infants: 0 }, cabin: "ECONOMY" };
const contact = { name: "Nila Das", email: "nila@example.com", phone: "9876543210" };
const traveller = { type: "ADULT" as const, title: "Ms", firstName: "Nila", lastName: "Das", gender: "F" };
const booking = (id: string) => db.booking.findUniqueOrThrow({ where: { id }, include: { payments: true } });
const subjects = () => mail.sent.map((m) => m.subject);
const fd = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
const went = async (p: Promise<unknown>) => ((await p.catch((e: Error) => e)) as Error).message;

async function draft(actor: Actor = { channel: "B2C" }) {
  const r = await searchedFlights(q);
  const b = await createFlightDraft(actor, q, [r.onward[0].fares[0].id]);
  return saveDetails(b.id, { travellers: [traveller], contact });
}
/** Rewrites part of the saved trip, the way time passing would. */
async function edit(id: string, change: (it: { sessionExpiresAt?: string; option: { segments: { depart: string }[] } }) => void) {
  const it = JSON.parse((await booking(id)).itinerary);
  change(it);
  await db.booking.update({ where: { id }, data: { itinerary: JSON.stringify(it) } });
}
const past = (it: { option: { segments: { depart: string }[] } }) => void (it.option.segments[0].depart = `${day(-1)}T06:00`);

let n = 0;
async function company() {
  const c = await db.company.create({ data: { name: `Live Co ${++n}`, contactEmail: `live${n}@co.test`, status: "ACTIVE", billingMode: "WALLET", walletBalance: 500000, policy: { create: { maxCabin: "BUSINESS", minAdvanceDays: 0, approvalMode: "ALWAYS" } } } });
  const user = (name: string, role: string) => db.user.create({ data: { email: `${name}${n}@co.test`, name, passwordHash: "x", role, companyId: c.id } });
  const [emp, boss] = [await user("emp", "CORP_TRAVELLER"), await user("boss", "CORP_ADMIN")];
  return { c, emp, boss, as: { channel: "CORPORATE", companyId: c.id, userId: emp.id, travellerUserId: emp.id } as Actor };
}

beforeAll(async () => {
  await db.payment.deleteMany();
});
beforeEach(() => {
  jar.clear();
  mail.sent.length = 0;
  mail.broken = false;
  delete mailHealth.failedAt;
  vi.stubEnv("SMTP_URL", "smtps://user:pass@mail.test:465");
  vi.stubEnv("ALERT_EMAIL", "desk@max.test");
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("payments the gateway never told us about", () => {
  async function open() {
    vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_key");
    vi.stubEnv("RAZORPAY_KEY_SECRET", "shh");
    const b = await draft();
    await db.booking.update({ where: { id: b.id }, data: { status: "PENDING_PAYMENT" } });
    const p = await db.payment.create({ data: { bookingId: b.id, provider: "RAZORPAY", merchantTxnId: `LOST${++n}`, gid: `order_LOST${n}`, amount: b.total, status: "INITIATED", test: true, createdAt: new Date(Date.now() - 10 * 60_000) } });
    return { b, p };
  }

  it("books the trip when the bank says it was paid", async () => {
    const { b, p } = await open();
    const ask = vi.spyOn(razorpay, "status").mockResolvedValue({ status: "SUCCESS", amount: p.amount, currency: "INR", raw: {} } as never);
    expect(await recheckOpenPayments()).toEqual({ asked: 1, found: 1 });
    expect((await booking(b.id)).status).toBe("CONFIRMED");
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it("leaves an unpaid one alone, and doesn't ask again at once", async () => {
    const { b } = await open();
    const ask = vi.spyOn(razorpay, "status").mockResolvedValue({ status: "PENDING", raw: {} } as never);
    await recheckOpenPayments();
    await recheckOpenPayments();
    expect(ask).toHaveBeenCalledTimes(1);
    expect((await booking(b.id)).status).toBe("PENDING_PAYMENT");
    await db.payment.deleteMany({ where: { bookingId: b.id } });
  });

  it("tells the desk when the gateway can't be asked", async () => {
    const { b } = await open();
    vi.spyOn(razorpay, "status").mockRejectedValue(new Error("401"));
    await recheckOpenPayments();
    expect(subjects().join()).toMatch(/can't check payments/);
    await db.payment.deleteMany({ where: { bookingId: b.id } });
  });

  it("shows the booking when the return from the gateway can't be checked", async () => {
    const { b, p } = await open();
    const req = new NextRequest("http://localhost/api/payments/callback", { method: "POST", body: new URLSearchParams({ razorpay_order_id: p.gid!, razorpay_payment_id: "pay_1", razorpay_signature: "bad" }), headers: { "content-type": "application/x-www-form-urlencoded" } });
    expect((await callback(req)).headers.get("location")).toContain(`/booking/${b.id}`);
    await db.payment.deleteMany({ where: { bookingId: b.id } });
  });
});

describe("trips whose time has come", () => {
  it("reads departures on the airport's own clock", () => {
    const from = (code: string) => ({ product: "FLIGHT", itinerary: JSON.stringify({ option: { segments: [{ from: code, depart: "2027-01-10T06:00" }] } }) });
    expect(new Date(startsAt(from("DEL"))).toISOString()).toBe("2027-01-10T00:30:00.000Z");
    expect(new Date(startsAt(from("DXB"))).toISOString()).toBe("2027-01-10T02:00:00.000Z");
  });

  it("can't be paid for once the flight has left", async () => {
    const b = await draft();
    await edit(b.id, past);
    await expect(startCheckout(b.id, "http://x")).rejects.toThrow(/already left/);
    expect(await db.payment.count({ where: { bookingId: b.id } })).toBe(0);
  });

  it("lets a stay be bought on its check-in day but not after", () => {
    const stay = (d: string) => ({ product: "HOTEL", itinerary: JSON.stringify({ search: { checkIn: d } }) });
    expect(tooLate(stay(day(0)))).toBeNull();
    expect(tooLate(stay(day(-1)))).toMatch(/passed/);
  });

  it("closes online cancellation by the real departure time", async () => {
    const b = await draft();
    await edit(b.id, past);
    await db.booking.update({ where: { id: b.id }, data: { status: "CONFIRMED" } });
    expect(selfCancelBlocker(await booking(b.id))).not.toBeNull();
  });

  it("isn't retried with the supplier either", async () => {
    const b = await draft();
    await edit(b.id, past);
    await db.booking.update({ where: { id: b.id }, data: { status: "FAILED" } });
    expect(await renewForRetry(b.id)).toMatch(/already started/);
  });
});

describe("company approvals", () => {
  it("emails the approver when a trip waits, and not the traveller", async () => {
    const { boss, emp, as } = await company();
    const b = await draft(as);
    await startCheckout(b.id, "http://x");
    await askForApproval(b.id);
    const to = mail.sent.filter((m) => /Approval needed/.test(m.subject)).map((m) => m.to[0]);
    expect(to).toEqual([boss.email]);
    expect(to).not.toContain(emp.email);
  });

  it("tells the desk when nobody at the company may approve", async () => {
    const { boss, as } = await company();
    const b = await draft(as);
    await startCheckout(b.id, "http://x");
    await db.user.update({ where: { id: boss.id }, data: { active: false } });
    await askForApproval(b.id);
    expect(subjects().join()).toMatch(/Nobody can approve/);
  });

  it("emails the traveller when the trip is turned down", async () => {
    const { boss, as } = await company();
    const b = await draft(as);
    await startCheckout(b.id, "http://x");
    await createSession(boss);
    expect(await went(decideApprovalAction(fd({ bookingId: b.id, decision: "reject", note: "Use the train", seen: paymentFingerprint(await booking(b.id)) })))).toMatch(/REDIRECT/);
    expect((await booking(b.id)).status).toBe("REJECTED");
    expect(mail.sent.find((m) => /not approved/i.test(m.subject))?.text).toContain("Use the train");
  });

  it("doesn't book or charge a trip approved after it left", async () => {
    const { c, boss, as } = await company();
    const b = await draft(as);
    await startCheckout(b.id, "http://x");
    await edit(b.id, past);
    expect((await approveBooking(b.id, boss.id)).kind).toBe("failed");
    expect(await booking(b.id)).toMatchObject({ status: "PAYMENT_FAILED", payments: [] });
    expect((await db.company.findUniqueOrThrow({ where: { id: c.id } })).walletBalance).toBe(500000);
  });
});

describe("admin", () => {
  async function paid() {
    const b = await draft();
    await startCheckout(b.id, "http://x");
    const p = await db.payment.findFirstOrThrow({ where: { bookingId: b.id }, orderBy: { createdAt: "desc" } });
    await handlePaymentResult({ provider: "MOCK", merchantTxnId: p.merchantTxnId, gid: `SBX${p.merchantTxnId}`, status: "SUCCESS", amount: p.amount });
    return booking(b.id);
  }
  beforeEach(async () => {
    const a = await db.user.upsert({ where: { email: "live-admin@max.test" }, update: {}, create: { email: "live-admin@max.test", name: "Admin", passwordHash: "x", role: "ADMIN" } });
    await createSession(a, { mfa: true });
  });

  it("lists a cancelled booking whose refund failed, and emails the customer once it is done", async () => {
    const b = await paid();
    expect(b.status).toBe("CONFIRMED");
    vi.spyOn(mockGateway, "refund").mockRejectedValue(new Error("no balance"));
    await cancelBookingAction(null, fd({ id: b.id, reason: "asked by phone", refund: "700" }));
    await progressCancellations();
    expect((await booking(b.id)).status).toBe("CANCELLED");
    expect(await db.booking.count({ where: { AND: [{ id: b.id }, bookingWhere({ status: "ATTENTION" } as never)] } })).toBe(1);
    const before = (await navCounts()) as unknown as Record<string, number>;
    expect(Math.max(...Object.values(before))).toBeGreaterThan(0);
    mail.sent.length = 0;
    const done = await markRefundDoneAction(null, fd({ id: b.id }));
    expect(done?.message).toMatch(/customer was emailed/);
    expect(subjects().join()).toMatch(/Refund sent/);
    expect(await db.booking.count({ where: { AND: [{ id: b.id }, bookingWhere({ status: "ATTENTION" } as never)] } })).toBe(0);
  });

  it("doesn't claim the customer was emailed when the mail server is down", async () => {
    const b = await paid();
    vi.spyOn(mockGateway, "refund").mockRejectedValue(new Error("no balance"));
    await cancelBookingAction(null, fd({ id: b.id, reason: "asked by phone", refund: "700" }));
    await progressCancellations();
    mail.broken = true;
    expect((await markRefundDoneAction(null, fd({ id: b.id })))?.message).toMatch(/couldn't email/);
    expect(mailHealth.reason).toMatch(/down/);
  });
});

describe("searches that would book the wrong thing", () => {
  it("keeps the children's ages in the hotel search", () => {
    const s = { city: "GOA", checkIn: day(20), checkOut: day(22), rooms: [{ adults: 2, children: 2, childAges: [0, 11] }, { adults: 1, children: 0 }] };
    expect(parseHotelSearch(Object.fromEntries(new URLSearchParams(hotelSearchQuery(s))))?.rooms).toEqual(s.rooms);
    // An old link without ages still opens.
    expect(parseHotelSearch({ city: "GOA", rooms: "2-1" })?.rooms).toEqual([{ adults: 2, children: 1 }]);
  });

  it("refuses a return flight that leaves before the first one lands", async () => {
    const s = { ...q, returnDate: q.date };
    const r = await searchedFlights(s);
    const late = r.onward.toSorted((a, b) => b.segments.at(-1)!.arrive.localeCompare(a.segments.at(-1)!.arrive))[0];
    const early = r.return.toSorted((a, b) => a.segments[0].depart.localeCompare(b.segments[0].depart))[0];
    await expect(createFlightDraft({ channel: "B2C" }, s, [late.fares[0].id, early.fares[0].id])).rejects.toThrow(/leaves before you arrive/);
  });
});

describe("small things that went wrong quietly", () => {
  it("reads numbers from the server settings safely", () => {
    for (const [v, want] of [["", 7], ["5 min", 7], ["0", 7], ["25,000", 25000], ["60", 60]] as const) {
      vi.stubEnv("SOME_NUMBER", v);
      expect(envNumber("SOME_NUMBER", 7)).toBe(want);
    }
  });

  it("ignores capitals when searching on PostgreSQL", () => {
    vi.stubEnv("DATABASE_URL", "postgresql://x");
    expect(has("shah")).toEqual({ contains: "shah", mode: "insensitive" });
  });

  it("only counts enquiries that were filled in right", async () => {
    const allowed = vi.fn(() => true);
    expect((await createEnquiry({ kind: "TOUR" }, { allowed })).ok).toBe(false);
    expect(allowed).not.toHaveBeenCalled();
  });
});
