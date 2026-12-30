import "server-only";
import type { Booking, Company, Payment, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { gateway, gatewayFor, testPayment } from "@/lib/payments";
import { readRefund, type RefundState } from "@/lib/payments/phonepe";
import { alertDesk } from "@/lib/alerts";
import { sendBookingNote } from "@/lib/email";
import { money, safeJson } from "@/lib/format";

export interface RefundOutcome {
  /** Money the gateway, wallet or credit line accepted. */
  refunded: number;
  /** Money that still has to go back because a refund was rejected, failed or got no clear answer. */
  failed: number;
  errors: string[];
  /** The part of `failed` that simply waits for staff to approve it. */
  waiting?: number;
}

/**
 * Card and UPI refunds can't be called back, so none leaves by itself: it waits on the payment (refundDue) until
 * staff press Send refund in admin. REFUNDS=auto on the server sends them straight away instead. Money on a
 * company's own MaxTravel balance always goes back at once.
 */
export const refundsWait = () => process.env.REFUNDS?.trim().toLowerCase() !== "auto";

const round2 = (n: number) => Math.round(n * 100) / 100;
const stamp = (amt: number, err: string) => `${new Date().toISOString().slice(0, 16)} ${money(amt)}: ${err}`.slice(0, 500);
const UNCLEAR = "The gateway gave no clear answer, so the refund may or may not have gone through. Check the gateway dashboard before sending it again";

const WAITS = "It waits for approval in admin";

type Sent = { ok: true } | { ok: false; error: string; unclear?: boolean };

/** Asks the gateway for a refund. A thrown error means nobody knows whether the money went back. */
async function sendToGateway(p: Payment, amt: number): Promise<Sent> {
  if (!p.gid) return { ok: false, error: "No gateway reference on this payment" };
  try {
    // Always send the exact amount: a "full" refund after an earlier partial one would be rejected.
    const r = await (gatewayFor(p.provider) ?? gateway()).refund(p.gid, amt);
    return r.ok ? { ok: true } : { ok: false, error: `Gateway did not accept the refund${r.raw ? `: ${JSON.stringify(r.raw).slice(0, 200)}` : ""}` };
  } catch (e) {
    return { ok: false, unclear: true, error: `${UNCLEAR} (${(e as Error).message || "refund call failed"})` };
  }
}

/** The payment changed between reading it and claiming it. */
class Moved extends Error {}

/** Company money: the payment, the balance and the ledger row change together or not at all. */
async function refundCompany(p: Payment, company: Company, amt: number, note: string) {
  const refunded = round2(p.refunded + amt);
  await db.$transaction(async (tx) => {
    const claimed = await tx.payment.updateMany({
      where: { id: p.id, status: "SUCCESS", refunded: p.refunded, refundingAt: null },
      data: { refunded, refundError: null, status: refunded >= p.amount - 0.5 ? "REFUNDED" : "SUCCESS" },
    });
    if (!claimed.count) throw new Moved();
    if (p.provider === "WALLET") {
      const c = await tx.company.update({ where: { id: company.id }, data: { walletBalance: { increment: amt } } });
      await tx.walletTxn.create({ data: { companyId: c.id, type: "REFUND", amount: amt, balanceAfter: c.walletBalance, bookingId: p.bookingId, note } });
    } else {
      await tx.company.update({ where: { id: company.id }, data: { creditUsed: { decrement: amt } } });
    }
  });
}

/** Notes on the payment what should go back, without sending anything. */
async function holdRefund(p: Payment, amt: number): Promise<Sent> {
  const w = await db.payment.updateMany({ where: { id: p.id, status: "SUCCESS", refunded: p.refunded, refundDue: p.refundDue, refundingAt: null }, data: { refundDue: round2(p.refundDue + amt) } });
  if (!w.count) throw new Moved();
  return { ok: false, error: WAITS };
}

async function refundCard(p: Payment, amt: number): Promise<Sent> {
  const claimed = await db.payment.updateMany({ where: { id: p.id, status: "SUCCESS", refunded: p.refunded, refundingAt: null }, data: { refundingAt: new Date() } });
  if (!claimed.count) throw new Moved();
  const r = await sendToGateway(p, amt);
  const refunded = round2(p.refunded + amt);
  await db.payment.update({
    where: { id: p.id },
    data: r.ok
      ? { refunded, refundDue: round2(Math.max(0, p.refundDue - amt)), refundError: null, refundingAt: null, status: refunded >= p.amount - 0.5 ? "REFUNDED" : "SUCCESS" }
      : { refundError: stamp(amt, r.error), ...(r.unclear ? {} : { refundingAt: null }) },
  });
  return r;
}

/**
 * Sends money back to wherever it came from (gateway, company wallet or credit line), up to `amount`
 * (default: everything not yet refunded). Each payment is claimed before its money moves, so two
 * refunds at the same moment can't both send it. A payment is marked REFUNDED only once all of it is
 * back, and only after the gateway accepted the refund. A rejected refund is kept on the payment
 * (refundError) and the desk is alerted, so nobody assumes it went through.
 */
export async function refundMoney(bookingId: string, note: string, amount?: number): Promise<RefundOutcome> {
  const b = await db.booking.findUnique({ where: { id: bookingId }, include: { payments: true, company: true } });
  const out: RefundOutcome = { refunded: 0, failed: 0, errors: [] };
  if (!b) return out;
  let left = amount === undefined ? Infinity : round2(Math.max(0, amount));
  for (const { id } of b.payments.filter((x) => x.status === "SUCCESS")) {
    for (let attempt = 0; attempt < 4 && left > 0; attempt++) {
      const p = await db.payment.findUniqueOrThrow({ where: { id } });
      const company = (p.provider === "WALLET" || p.provider === "CREDIT") && !!b.company;
      const wait = !company && refundsWait();
      // What already waits for approval isn't asked for a second time.
      const amt = round2(Math.min(p.amount - p.refunded - (wait ? p.refundDue : 0), left));
      if (p.status !== "SUCCESS" || amt <= 0) break;
      let r: Sent;
      try {
        if (p.refundingAt) r = { ok: false, error: "An earlier refund of this payment hasn't been settled yet. Check the gateway dashboard" };
        else if (company) r = await refundCompany(p, b.company!, amt, note).then(() => ({ ok: true as const }));
        else if (wait) r = await holdRefund(p, amt);
        else r = await refundCard(p, amt);
      } catch (e) {
        if (e instanceof Moved) continue; // look again at what is left to refund
        r = { ok: false, error: (e as Error).message || "Refund failed" };
        await db.payment.update({ where: { id }, data: { refundError: stamp(amt, r.error) } }).catch(() => {});
      }
      if (r.ok) out.refunded = round2(out.refunded + amt);
      else {
        out.failed = round2(out.failed + amt);
        if (r.error === WAITS) out.waiting = round2((out.waiting ?? 0) + amt);
        out.errors.push(r.error);
      }
      left = round2(left - amt);
      break;
    }
  }
  if (out.waiting) {
    await alertDesk(`refund-due:${b.id}`, `Approve a refund of ${money(out.waiting)} for ${b.ref}`, [
      `${money(out.waiting)} should go back to the customer for ${b.ref} (${b.title}).`,
      "Nothing has been sent. Open the booking in admin, check it, and press Send refund.",
    ], { everyMinutes: 10 });
  }
  if (out.failed > (out.waiting ?? 0)) {
    await alertDesk(`refund:${b.id}`, `Refund failed for ${b.ref}`, [
      `${money(out.failed - (out.waiting ?? 0))} could not be refunded for ${b.ref} (${b.title}).`,
      `Reason: ${out.errors.filter((e) => e !== WAITS).join("; ")}`,
      "Check it on the gateway dashboard and refund it there if it hasn't gone back, then use Mark refund done on the booking.",
    ], { everyMinutes: 10 });
  }
  return out;
}

/** What is held and not already waiting to go back. A new refund can only take from this. */
export const freeAmount = (payments: { status: string; amount: number; refunded: number; refundDue: number }[]) => round2(heldAmount(payments) - payments.filter((p) => p.status === "SUCCESS").reduce((a, p) => a + p.refundDue, 0));

/** What is still held for a booking (paid and not yet refunded). */
export function heldAmount(payments: { status: string; amount: number; refunded: number }[]) {
  return round2(payments.filter((p) => p.status === "SUCCESS").reduce((a, p) => a + p.amount - p.refunded, 0));
}

/**
 * Sends back money that was captured but doesn't fit its booking (wrong amount, changed booking, paid
 * twice). Nothing was booked with it. The desk is told either way; if the gateway refuses the refund
 * the payment stays CAPTURED_MISMATCH until someone returns the money by hand.
 */
export async function refundMismatch(paymentId: string) {
  const p = await db.payment.findUnique({ where: { id: paymentId }, include: { booking: true } });
  if (!p || p.status !== "CAPTURED_MISMATCH") return false;
  if (refundsWait()) return holdMismatch(p);
  const claimed = await db.payment.updateMany({ where: { id: p.id, status: "CAPTURED_MISMATCH", refundingAt: null }, data: { refundingAt: new Date() } });
  if (!claimed.count) return false; // someone else is already sending it back
  const amt = p.captured ?? p.amount;
  const r = await sendToGateway(p, amt);
  const err = r.ok ? "" : r.error;
  await db.payment.update({
    where: { id: p.id },
    data: r.ok ? { status: "REFUNDED", refunded: amt, refundError: null, refundingAt: null } : { refundError: stamp(amt, r.error), ...(r.unclear ? {} : { refundingAt: null }) },
  });
  await alertDesk(`mismatch:${p.id}`, `Payment didn't match ${p.booking.ref}`, [
    `${money(amt)} was paid for ${p.booking.ref} (${p.booking.title}) but wasn't used. ${p.note ?? "It didn't fit the booking"}.`,
    err ? `The automatic refund failed: ${err}. Refund it from the gateway dashboard, then use Mark refund done on the booking.` : "It was refunded automatically. The customer may need help booking again.",
    `Payment ${p.merchantTxnId}`,
  ]);
  const told = returnedPayment([{ status: err ? "CAPTURED_MISMATCH" : "REFUNDED", captured: amt, amount: p.amount }]);
  if (told) await sendBookingNote(p.bookingId, "About your payment", "Your payment couldn't be used", [told]).catch((e) => console.error("mismatch email failed", e));
  return !err;
}

/* ---------------- Refunds the gateway finishes later ---------------- */

/**
 * Records how a PhonePe refund ended. One that failed after PhonePe had accepted it puts the money back on
 * the payment as still owed, exactly like a refund that was refused straight away, and tells the desk.
 */
export async function settleGatewayRefund(id: string, now: { state: RefundState; gatewayId?: string; reason?: string }) {
  const r = await db.gatewayRefund.findUnique({ where: { id }, include: { payment: { include: { booking: true } } } });
  if (!r || r.state !== "PENDING") return false;
  // Our own refund call hasn't written its result yet; the next check picks this up.
  if (r.payment.refundingAt) return false;
  if (now.state === "PENDING") {
    await db.gatewayRefund.updateMany({ where: { id, state: "PENDING" }, data: { checkedAt: new Date(), ...(now.gatewayId ? { gatewayId: now.gatewayId } : {}) } });
    return false;
  }
  const row = { state: now.state, reason: now.reason ?? null, checkedAt: new Date(), ...(now.gatewayId ? { gatewayId: now.gatewayId } : {}) };
  if (now.state === "COMPLETED") return (await db.gatewayRefund.updateMany({ where: { id, state: "PENDING" }, data: row })).count === 1;
  const p = r.payment;
  const err = `PhonePe accepted the refund but couldn't complete it${now.reason ? ` (${now.reason})` : ""}`;
  const done = await db.$transaction(async (tx) => {
    if (!(await tx.gatewayRefund.updateMany({ where: { id, state: "PENDING" }, data: row })).count) return false;
    const w = await tx.payment.updateMany({
      where: { id: p.id, status: p.status, refunded: p.refunded, refundingAt: null },
      data: { refunded: round2(Math.max(0, p.refunded - r.amount)), refundDue: round2(p.refundDue + r.amount), refundError: stamp(r.amount, err), status: p.captured != null ? "CAPTURED_MISMATCH" : "SUCCESS" },
    });
    if (!w.count) throw new Moved(); // changed meanwhile: undone here, and tried again at the next check
    if (p.captured != null) return true;
    // "Mark refund done" goes by what a cancellation still owes, and by whether staff already ticked it off.
    await noteCancellationRefund(tx, p.bookingId, -r.amount);
    await tx.booking.update({ where: { id: p.bookingId }, data: { refundVerifiedAt: null } });
    return true;
  }).catch((e) => {
    if (e instanceof Moved) return false;
    throw e;
  });
  if (!done) return false;
  await alertDesk(`refund-late:${id}`, `Refund failed for ${p.booking.ref}`, [
    `${money(r.amount)} for ${p.booking.ref} (${p.booking.title}) didn't reach the customer. ${err}.`,
    "The customer may have been told it was on its way. Open the booking in admin and press Send refund to try again, or refund it on the PhonePe dashboard and use Mark refund done.",
    `Refund ${id}, payment ${p.merchantTxnId}`,
  ]);
  return true;
}

/** Background job: asks PhonePe about refunds it hasn't finished, newer ones more often. */
export async function recheckGatewayRefunds(now = Date.now()) {
  const list = await db.gatewayRefund.findMany({ where: { state: "PENDING" }, orderBy: [{ checkedAt: "asc" }], include: { payment: { include: { booking: { select: { ref: true } } } } }, take: 200 });
  const out = { asked: 0, settled: 0 };
  for (const r of list) {
    const age = now - r.createdAt.getTime();
    if (out.asked >= 40) break;
    if (r.checkedAt && now - r.checkedAt.getTime() < Math.min(6 * 3600_000, Math.max(4 * 60_000, age / 4))) continue;
    // One sent with test keys can't be looked up with live ones, or the other way round.
    if ((r.payment.test ?? false) !== testPayment(r.payment.provider)) continue;
    out.asked++;
    try {
      if (await settleGatewayRefund(r.id, await readRefund(r.id))) out.settled++;
    } catch (e) {
      console.warn(`[refunds] ${r.payment.booking.ref}: couldn't ask PhonePe about refund ${r.id}:`, (e as Error).message);
    }
    if (age > 7 * 86400_000) {
      await alertDesk(`refund-slow:${r.id}`, `Refund for ${r.payment.booking.ref} is taking long`, [
        `${money(r.amount)} for ${r.payment.booking.ref} was sent to PhonePe more than a week ago and isn't finished.`,
        `Ask PhonePe about refund ${r.id}.`,
      ], { everyMinutes: 24 * 60 });
    }
  }
  return out;
}

/** The same, when refunds wait for approval: the amount is noted and the desk and the customer are told. */
async function holdMismatch(p: Payment & { booking: Booking }) {
  const amt = p.captured ?? p.amount;
  const w = await db.payment.updateMany({ where: { id: p.id, status: "CAPTURED_MISMATCH", refundDue: 0, refundingAt: null }, data: { refundDue: amt } });
  if (!w.count) return false;
  await alertDesk(`mismatch:${p.id}`, `Payment didn't match ${p.booking.ref}`, [
    `${money(amt)} was paid for ${p.booking.ref} (${p.booking.title}) but wasn't used. ${p.note ?? "It didn't fit the booking"}.`,
    "Nothing has been sent back yet. Open the booking in admin, check it, and press Send refund.",
    `Payment ${p.merchantTxnId}`,
  ]);
  const told = returnedPayment([{ status: "CAPTURED_MISMATCH", captured: amt, amount: p.amount }]);
  if (told) await sendBookingNote(p.bookingId, "About your payment", "Your payment couldn't be used", [told]).catch((e) => console.error("mismatch email failed", e));
  return false;
}

/** Refunds of a booking that wait for approval. One being sent, or without a clear answer, isn't offered again. */
export const dueRefunds = <P extends Pick<Payment, "status" | "refundDue" | "refundingAt">>(payments: P[]) => payments.filter((p) => p.refundDue > 0 && !p.refundingAt && ["SUCCESS", "CAPTURED_MISMATCH"].includes(p.status));

/** Refunds staff sent that got no clear answer. They stay locked until someone checks the gateway dashboard and marks them done. */
export const unclearRefunds = <P extends Pick<Payment, "status" | "refundDue" | "refundingAt" | "refundError">>(payments: P[]) =>
  payments.filter((p) => p.refundDue > 0 && !!p.refundingAt && !!p.refundError && ["SUCCESS", "CAPTURED_MISMATCH"].includes(p.status));

/**
 * Staff approved a waiting refund: sends exactly the amount they saw, once. If the gateway refuses it, it
 * keeps waiting and can be sent again; without a clear answer it is locked until staff check the dashboard.
 */
export async function sendDueRefund(paymentId: string, seen: number): Promise<{ ok: true; amount: number } | { ok: false; error: string }> {
  const p = await db.payment.findUnique({ where: { id: paymentId } });
  if (!p || !dueRefunds([p]).length || !(Math.abs(p.refundDue - seen) <= 0.001)) return { ok: false, error: "This refund has just changed or was already handled. Reload the page and look again." };
  const amt = p.refundDue;
  const claimed = await db.payment.updateMany({ where: { id: p.id, status: p.status, refunded: p.refunded, refundDue: p.refundDue, refundingAt: null }, data: { refundingAt: new Date(), refundError: null } });
  if (!claimed.count) return { ok: false, error: "Someone else has just handled this refund. Reload the page." };
  const r = await sendToGateway(p, amt);
  if (!r.ok) {
    await db.payment.update({ where: { id: p.id }, data: { refundError: stamp(amt, r.error), ...(r.unclear ? {} : { refundingAt: null }) } });
    return { ok: false, error: r.error };
  }
  const refunded = round2(p.refunded + amt);
  await db.payment.update({
    where: { id: p.id },
    data: { refunded, refundDue: 0, refundError: null, refundingAt: null, status: p.status === "CAPTURED_MISMATCH" || refunded >= p.amount - 0.5 ? "REFUNDED" : "SUCCESS" },
  });
  if (p.status === "SUCCESS") await noteCancellationRefund(db, p.bookingId, amt);
  return { ok: true, amount: amt };
}

/** Keeps a finished cancellation's own record of what went back in step. A negative amount came undone. */
async function noteCancellationRefund(tx: Pick<Prisma.TransactionClient, "booking">, bookingId: string, amount: number) {
  const b = await tx.booking.findUniqueOrThrow({ where: { id: bookingId }, select: { cancellation: true } });
  const c = safeJson<{ state?: string; refunded?: number; refundFailed?: number } | null>(b.cancellation, null);
  if (c?.state !== "DONE") return;
  const next = { ...c, refunded: round2(Math.max(0, (c.refunded ?? 0) + amount)), refundFailed: round2(Math.max(0, (c.refundFailed ?? 0) - amount)) || undefined };
  await tx.booking.update({ where: { id: bookingId }, data: { cancellation: JSON.stringify(next) } });
}

/** What to tell the customer about their newest payment that arrived but couldn't be used, or null. */
export function returnedPayment(payments: { status: string; captured: number | null; amount: number }[]) {
  const p = payments.find((x) => x.captured != null);
  if (!p) return null;
  const amt = money(p.captured ?? p.amount);
  return p.status === "REFUNDED"
    ? `We received ${amt}, but it didn't match the booking's current details, so we've refunded it to your original payment method. Banks usually show it within 5 to 7 working days.`
    : `We received ${amt}, but it didn't match the booking's current details. Our desk is sending it back to you and will be in touch.`;
}
