import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => new Map<string, string>());
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (n: string) => (jar.has(n) ? { name: n, value: jar.get(n)! } : undefined), set: (n: string, v: string) => void jar.set(n, v), delete: (n: string) => void jar.delete(n) }),
  headers: async () => new Headers(),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

import { cancelMyBookingAction, quoteMyCancellationAction } from "@/app/actions/manage-booking";
import { cancelBookingAction, markRefundDoneAction, retrySupplierAction, sendRefundAction } from "@/lib/admin/actions/bookings";
import { bookingWhere } from "@/lib/admin/queries";
import { createSession } from "@/lib/auth";
import { cancellationOf, progressCancellations } from "@/lib/booking/cancellation";
import { refundPart, createFlightDraft, handlePaymentResult, saveDetails, startCheckout } from "@/lib/booking/service";
import { sendDueRefund } from "@/lib/booking/refunds";
import { db } from "@/lib/db";
import { addDays, toDay } from "@/lib/format";
import { mockGateway } from "@/lib/payments/mock";
import { mockFlights } from "@/lib/providers/mock/flights";
import { SupplierError } from "@/lib/providers/types";
import { searchedFlights } from "./search-helper";

// Nothing goes back to a card or UPI account until an admin presses Send refund.
const s = { from: "DEL", to: "BOM", date: toDay(addDays(new Date(), 26)), pax: { adults: 1, children: 0, infants: 0 }, cabin: "ECONOMY" as const };
async function started() {
  const id = (await searchedFlights(s)).onward[0].fares[0].id;
  const b = await createFlightDraft({ channel: "B2C" }, s, [id]);
  await saveDetails(b.id, { travellers: [{ type: "ADULT", title: "Mr", firstName: "Ravi", lastName: "Kumar", gender: "M" }], contact: { name: "Ravi Kumar", email: "ravi@example.com", phone: "9876543210" } });
  await startCheckout(b.id, "http://x");
  return payOf(b.id);
}
const payOf = (bookingId: string) => db.payment.findFirstOrThrow({ where: { bookingId }, orderBy: { createdAt: "desc" } });
const booking = (id: string) => db.booking.findUniqueOrThrow({ where: { id } });
async function paid(amount?: number) {
  const p = await started();
  await handlePaymentResult({ provider: "MOCK", merchantTxnId: p.merchantTxnId, gid: `SBX${p.merchantTxnId}`, status: "SUCCESS", amount: amount ?? p.amount });
  return payOf(p.bookingId);
}
const fd = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
const send = (p: { id: string; refundDue: number }) => sendRefundAction(null, fd({ paymentId: p.id, amount: String(p.refundDue) }));
const listed = (id: string) => db.booking.count({ where: { AND: [{ id }, bookingWhere({ status: "ATTENTION" } as never)] } });
let refund: ReturnType<typeof vi.spyOn>;

beforeEach(async () => {
  vi.stubEnv("REFUNDS", "");
  refund = vi.spyOn(mockGateway, "refund");
  const a = await db.user.upsert({ where: { email: "refund-admin@max.test" }, update: {}, create: { email: "refund-admin@max.test", name: "Admin", passwordHash: "x", role: "ADMIN" } });
  await createSession(a, { mfa: true });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("refunds wait for approval", () => {
  async function cancelled() {
    const p = await paid();
    await cancelBookingAction(null, fd({ id: p.bookingId, refund: "700" }));
    await progressCancellations();
    expect((await booking(p.bookingId)).status).toBe("CANCELLED");
    return payOf(p.bookingId);
  }

  it.each(["", "abc", "NaN", "699"])("doesn't send when the amount seen is %j", async (amount) => {
    const p = await cancelled();
    expect((await sendRefundAction(null, fd({ paymentId: p.id, amount })))?.ok).toBe(false);
    expect((await sendDueRefund(p.id, Number(amount || NaN))).ok).toBe(false);
    expect(refund).not.toHaveBeenCalled();
    expect(await payOf(p.bookingId)).toMatchObject({ refunded: 0, refundDue: 700, refundingAt: null });
  });
  it("holds a cancellation refund until it is sent, and sends it once", async () => {
    const p = await cancelled();
    expect(refund).not.toHaveBeenCalled();
    expect(p).toMatchObject({ status: "SUCCESS", refunded: 0, refundDue: 700 });
    expect(await listed(p.bookingId)).toBe(1);
    const all = await Promise.all([send(p), send(p)]);
    expect(all.filter((r) => r?.ok)).toHaveLength(1);
    expect(refund).toHaveBeenCalledTimes(1);
    expect(refund).toHaveBeenCalledWith(p.gid, 700);
    expect(await payOf(p.bookingId)).toMatchObject({ refunded: 700, refundDue: 0, refundingAt: null });
    expect(cancellationOf(await booking(p.bookingId))).toMatchObject({ refunded: 700 });
    expect(cancellationOf(await booking(p.bookingId))?.refundFailed).toBeUndefined();
    expect(await listed(p.bookingId)).toBe(0);
  });

  it("holds the refund of a booking the supplier refused, and forgets it when a retry works", async () => {
    const book = vi.spyOn(mockFlights, "book").mockRejectedValueOnce(new SupplierError("Sold out"));
    const p = await paid();
    expect((await booking(p.bookingId)).status).toBe("FAILED");
    expect(p.refundDue).toBe(p.amount);
    expect(refund).not.toHaveBeenCalled();
    book.mockRestore();
    expect((await retrySupplierAction(null, fd({ id: p.bookingId })))?.ok).toBe(true);
    expect(await payOf(p.bookingId)).toMatchObject({ status: "SUCCESS", refundDue: 0, refunded: 0 });
    expect((await send(p))?.ok).toBe(false);
    expect(refund).not.toHaveBeenCalled();
  });

  it("holds a payment that doesn't match its booking", async () => {
    const p = await paid(1);
    expect(p).toMatchObject({ status: "CAPTURED_MISMATCH", refundDue: 1 });
    expect(refund).not.toHaveBeenCalled();
    expect((await send(p))?.ok).toBe(true);
    expect(refund).toHaveBeenCalledWith(p.gid, 1);
    expect(await payOf(p.bookingId)).toMatchObject({ status: "REFUNDED", refunded: 1, refundDue: 0 });
  });

  it("can be tried again when the gateway refuses, and is locked when nobody knows", async () => {
    const p = await cancelled();
    refund.mockResolvedValueOnce({ ok: false } as never);
    expect((await send(p))?.ok).toBe(false);
    refund.mockRejectedValueOnce(new Error("timeout") as never);
    expect((await send(p))?.message).toMatch(/no clear answer/);
    expect((await send(p))?.ok).toBe(false);
    expect(refund).toHaveBeenCalledTimes(2);
  });

  it("sends nothing when staff already refunded it themselves", async () => {
    const p = await cancelled();
    expect((await markRefundDoneAction(null, fd({ id: p.bookingId })))?.ok).toBe(true);
    expect(await payOf(p.bookingId)).toMatchObject({ refunded: 700, refundDue: 0 });
    expect((await send(p))?.ok).toBe(false);
    expect(refund).not.toHaveBeenCalled();
  });

  it("can be settled by hand on a booking that stands, when the gateway gave no clear answer", async () => {
    const p = await paid();
    await refundPart(p.bookingId, 500, "insurance that couldn't be issued");
    refund.mockRejectedValueOnce(new Error("timeout") as never);
    expect((await send(await payOf(p.bookingId)))?.ok).toBe(false);
    expect((await payOf(p.bookingId)).refundingAt).not.toBeNull();
    expect((await booking(p.bookingId)).status).toBe("CONFIRMED");
    expect((await markRefundDoneAction(null, fd({ id: p.bookingId })))?.ok).toBe(true);
    expect(await payOf(p.bookingId)).toMatchObject({ status: "SUCCESS", refunded: 500, refundDue: 0, refundingAt: null, refundError: null });
    // Counted once, and a later refund works again.
    expect((await markRefundDoneAction(null, fd({ id: p.bookingId })))?.ok).toBe(false);
    await refundPart(p.bookingId, 200, "later");
    expect((await send(await payOf(p.bookingId)))?.ok).toBe(true);
    expect((await payOf(p.bookingId)).refunded).toBe(700);
  });

  it("isn't settled by hand while it is still being sent", async () => {
    const p = await paid();
    await refundPart(p.bookingId, 500, "insurance");
    await db.payment.update({ where: { id: p.id }, data: { refundError: "refused earlier" } });
    let answer: (v: { ok: boolean }) => void = () => {};
    refund.mockReturnValueOnce(new Promise((r) => (answer = r)) as never);
    const sending = send(await payOf(p.bookingId));
    await vi.waitFor(() => expect(refund).toHaveBeenCalled());
    expect((await markRefundDoneAction(null, fd({ id: p.bookingId })))?.ok).toBe(false);
    answer({ ok: true });
    expect((await sending)?.ok).toBe(true);
    expect(await payOf(p.bookingId)).toMatchObject({ refunded: 500, refundDue: 0, refundingAt: null });
  });

  it("marks a refund from before the cancellation as done with it, so it can't be sent again", async () => {
    const p = await paid();
    await refundPart(p.bookingId, 500, "insurance");
    await cancelBookingAction(null, fd({ id: p.bookingId, refund: "0" }));
    await progressCancellations();
    expect((await booking(p.bookingId)).status).toBe("CANCELLED");
    expect((await payOf(p.bookingId)).refundDue).toBe(500);
    expect((await markRefundDoneAction(null, fd({ id: p.bookingId })))?.ok).toBe(true);
    const after = await payOf(p.bookingId);
    expect(after).toMatchObject({ refunded: 500, refundDue: 0 });
    expect((await send({ id: p.id, refundDue: 500 }))?.ok).toBe(false);
    expect(refund).not.toHaveBeenCalled();
  });

  it("never lets waiting refunds add up to more than was paid", async () => {
    const p = await paid();
    await refundPart(p.bookingId, 500, "insurance");
    await refundPart(p.bookingId, p.amount, "all of it");
    await refundPart(p.bookingId, 100, "again");
    expect((await payOf(p.bookingId)).refundDue).toBe(p.amount);
  });

  it("is only for admins", async () => {
    const p = await cancelled();
    jar.clear();
    expect((await send(p))?.ok).not.toBe(true);
    expect(refund).not.toHaveBeenCalled();
  });
});

describe("cancelling is done by our desk", () => {
  it("refuses a customer's cancellation, even from an old page or a signed-in admin", async () => {
    const p = await paid();
    expect(await quoteMyCancellationAction(p.bookingId)).toMatchObject({ ok: false, error: expect.stringMatching(/call or email us/) });
    expect(await cancelMyBookingAction(p.bookingId, "changed plans")).toMatchObject({ ok: false });
    expect((await booking(p.bookingId)).status).toBe("CONFIRMED");
  });
});
