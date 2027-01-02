"use server";
import type { Booking, Payment } from "@prisma/client";
import { db } from "@/lib/db";
import { fulfill, fullyPaid, holdHotel, markIssued, recheckSupplier, refundAndClose, releaseHotelHold, renewForRetry } from "@/lib/booking/service";
import { cancelBooking, cancellationOf, quoteCancellation } from "@/lib/booking/cancellation";
import { takePromo } from "@/lib/booking/promos";
import { dueRefunds, refundMoney, sendDueRefund, unclearRefunds } from "@/lib/booking/refunds";
import { money, round2 } from "@/lib/format";
import { fmtDateTime } from "@/lib/format";
import { emailEnabled, mailHealth, sendBookingConfirmation, sendBookingNote } from "@/lib/email";
import { assertAdmin, errMsg, refreshAdmin } from "../guard";
import { REFUND_MARK } from "../constants";

type R = { ok: boolean; message?: string } | null;
class PromoGone extends Error {}

export async function quoteCancellationAction(_p: R, fd: FormData): Promise<R> {
  try {
    await assertAdmin();
    const id = String(fd.get("id"));
    const q = await quoteCancellation(id);
    refreshAdmin(`/admin/bookings/${id}`);
    return { ok: true, message: `Supplier keeps ${money(q.supplierCharges)}. The customer would get ${money(q.refund)} back.` };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}

export async function cancelBookingAction(_p: R, fd: FormData): Promise<R> {
  try {
    const admin = await assertAdmin();
    const id = String(fd.get("id"));
    const reason = String(fd.get("reason") ?? "").trim();
    const raw = String(fd.get("refund") ?? "").replace(/[₹,\s]/g, "");
    const b = await db.booking.findUnique({ where: { id } });
    if (!b) return { ok: false, message: "Booking not found." };
    if (["CANCELLED", "REJECTED", "FAILED", "CANCELLING"].includes(b.status)) return { ok: false, message: "This booking is already closed or being cancelled." };
    let refundOverride: number | undefined;
    if (raw !== "") {
      const n = Number(raw);
      if (!Number.isFinite(n) || n < 0) return { ok: false, message: "Enter the refund as a number of rupees, or leave it as quoted." };
      refundOverride = n;
    }
    const after = await cancelBooking(id, { reason: `Cancelled by admin (${admin.name})${reason ? `: ${reason}` : ""}`, by: "ADMIN", refundOverride });
    refreshAdmin(`/admin/bookings/${id}`, "/admin/bookings");
    if (after.status === "CANCELLING") return { ok: true, message: `${b.ref} cancellation sent to the supplier. Once they confirm, the refund appears here for you to send.` };
    const c = cancellationOf(after);
    if (c?.refundFailed && dueRefunds(await db.payment.findMany({ where: { bookingId: id } })).length) return { ok: true, message: `${b.ref} is cancelled. The refund of ${money(c.refundFailed)} hasn't been sent: check it and press Send refund.` };
    if (c?.refundFailed) return { ok: false, message: `${b.ref} is cancelled, but the refund of ${money(c.refundFailed)} didn't go through. Refund it from the gateway dashboard, then use Mark refund done.` };
    return { ok: true, message: `${b.ref} cancelled.${c ? (c.refunded ? ` ${money(c.refunded)} was refunded.` : " Nothing was refundable.") : ""}` };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}

export async function refundAndCloseAction(_p: R, fd: FormData): Promise<R> {
  try {
    const admin = await assertAdmin();
    const id = String(fd.get("id"));
    const reason = String(fd.get("reason") ?? "").trim();
    const out = await refundAndClose(id, `Closed by admin (${admin.name})${reason ? `: ${reason}` : ""}`);
    refreshAdmin(`/admin/bookings/${id}`, "/admin/bookings", "/admin");
    if (out.waiting) return { ok: true, message: `Closed. The refund of ${money(out.waiting)} hasn't been sent: check it and press Send refund.` };
    return out.failed > 0
      ? { ok: false, message: `The booking is closed, but the refund of ${money(out.failed)} failed: ${out.errors.join("; ")}. Refund it from the gateway dashboard, then mark it done.` }
      : { ok: true, message: `Refunded ${money(out.refunded)} and closed.` };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}

export async function retrySupplierAction(_p: R, fd: FormData): Promise<R> {
  try {
    await assertAdmin();
    const id = String(fd.get("id"));
    const b = await db.booking.findUnique({ where: { id }, include: { payments: true } });
    if (!b) return { ok: false, message: "Booking not found." };
    if (b.status !== "FAILED") return { ok: false, message: "Only failed bookings can be retried." };
    if (!b.payments.some((p) => p.status === "SUCCESS")) return { ok: false, message: "The payment has already been refunded, so the booking can't be retried. Ask the customer to book again." };
    if (b.payments.some((p) => p.status === "SUCCESS" && p.refundingAt)) return { ok: false, message: "A refund for this booking is under way or got no clear answer, so it can't be booked again. Check the payment on the gateway dashboard first." };
    if (!fullyPaid(b)) return { ok: false, message: "Part of the payment has been refunded, so what is held doesn't cover this booking. Refund the rest and ask the customer to book again." };
    const stale = await renewForRetry(id);
    if (stale) return { ok: false, message: stale };
    // Claim it first, so two clicks (or two people) can't book it twice.
    // The promo code's use was given back when it failed, so it has to be free to take again.
    const claimed = await db.$transaction(async (tx) => {
      const w = await tx.booking.updateMany({ where: { id, status: "FAILED", payments: { none: { status: "SUCCESS", refundingAt: { not: null } } } }, data: { status: "PENDING_PAYMENT" } });
      if (!w.count) return "Someone is already retrying this booking.";
      // The money is being used after all, so it no longer waits to go back.
      await tx.payment.updateMany({ where: { bookingId: id, status: "SUCCESS" }, data: { refundDue: 0, refundError: null } });
      const hold = b.promoCode ? await takePromo(tx, await tx.booking.findUniqueOrThrow({ where: { id } }), { paid: true }) : null;
      if (hold && !hold.ok) throw new PromoGone(hold.reason);
      return null;
    }).catch((e) => {
      if (e instanceof PromoGone) return `The promo code ${b.promoCode} can't be used for this booking any more (${e.message}) Refund it and ask the customer to book again.`;
      throw e;
    });
    if (claimed) return { ok: false, message: claimed };
    const res = await fulfill(id);
    refreshAdmin(`/admin/bookings/${id}`, "/admin/bookings");
    const now = await db.booking.findUniqueOrThrow({ where: { id }, include: { payments: true } });
    if (now.status === "CONFIRMED") return { ok: true, message: `${b.ref} is now confirmed with the supplier.` };
    if (now.status === "PENDING_PAYMENT") return { ok: true, message: `The supplier has ${b.ref} but hasn't confirmed it yet. We check again every few minutes.` };
    const back = now.payments.some((p) => p.status === "SUCCESS") ? "The payment is still held: use Send refund, or refund it by hand." : "The payment has been refunded.";
    return { ok: false, message: res.kind === "failed" ? `Supplier still couldn't confirm: ${res.reason}. ${back}` : "Retry didn't complete." };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}

export async function markRefundDoneAction(_p: R, fd: FormData): Promise<R> {
  try {
    const admin = await assertAdmin();
    const id = String(fd.get("id"));
    const note = String(fd.get("reason") ?? "").trim();
    const b = await db.booking.findUnique({ where: { id }, include: { payments: true } });
    if (!b) return { ok: false, message: "Booking not found." };
    const closed = ["FAILED", "CANCELLED"].includes(b.status);
    const unmatched = b.payments.filter((p) => p.status === "CAPTURED_MISMATCH");
    // Part of a booking that otherwise stands, such as insurance that couldn't be issued.
    const own = b.payments.filter((p) => p.status === "SUCCESS");
    const parts = closed ? [] : [...dueRefunds(own), ...unclearRefunds(own)];
    if (!closed && !unmatched.length && !parts.length) return { ok: false, message: "Only failed or cancelled bookings have refunds to verify." };
    // Company wallet and credit money is ours to give back: send it, instead of only noting that it was.
    const owed = b.payments.filter((p) => p.status === "SUCCESS" && COMPANY.includes(p.provider) && (b.status === "FAILED" || p.refundError));
    if (closed && owed.length) {
      const out = await refundMoney(id, `Refund for ${b.ref}`, b.status === "FAILED" ? undefined : (cancellationOf(b)?.refundFailed ?? 0));
      refreshAdmin(`/admin/bookings/${id}`, "/admin/bookings", "/admin");
      if (out.failed > 0) return { ok: false, message: `${money(out.failed)} couldn't be returned to the company: ${out.errors.join("; ")}` };
    }
    // Money that never fitted the booking can be marked at any time; the booking's own payment only once it is closed.
    const returned = unmatched.map((p) =>
      db.payment.updateMany({ where: { id: p.id, status: "CAPTURED_MISMATCH" }, data: { status: "REFUNDED", refunded: p.captured ?? p.amount, refundDue: 0, refundError: null, refundingAt: null, note: `${p.note ? p.note + " · " : ""}${REFUND_MARK} ${admin.name} on ${fmtDateTime(new Date())}${note ? ` (${note})` : ""}` } }),
    );
    if (!closed) {
      await db.$transaction([
        ...returned,
        ...parts.map((p) => db.payment.updateMany({ where: { id: p.id, status: "SUCCESS", refunded: p.refunded, refundDue: p.refundDue, refundingAt: p.refundingAt }, data: { refunded: round2(p.refunded + p.refundDue), refundDue: 0, refundError: null, refundingAt: null } })),
      ]);
      refreshAdmin(`/admin/bookings/${id}`, "/admin/bookings", "/admin");
      const amount = unmatched.reduce((a, p) => a + (p.captured ?? p.amount), 0) + parts.reduce((a, p) => a + p.refundDue, 0);
      return { ok: true, message: `The refund on ${b.ref} is marked as done. ${await tellRefunded(id, b.title, amount)}` };
    }
    const byHand = outstanding(b);
    const sentBack = byHand.reduce((a, x) => a + x.amount, 0) + unmatched.reduce((a, p) => a + (p.captured ?? p.amount), 0);
    await db.$transaction([
      ...returned,
      ...byHand.map(({ p, amount }) => {
        const refunded = round2(p.refunded + amount);
        return db.payment.updateMany({ where: { id: p.id, status: "SUCCESS", refunded: p.refunded }, data: { status: refunded >= p.amount - 0.5 ? "REFUNDED" : "SUCCESS", refunded, refundDue: 0, refundError: null, refundingAt: null } });
      }),
      db.booking.update({
        where: { id },
        data: { refundVerifiedAt: new Date(), refundVerifiedBy: admin.id, failureReason: `${b.failureReason ? b.failureReason + " · " : ""}${REFUND_MARK} ${admin.name} on ${fmtDateTime(new Date())}${note ? ` (${note})` : ""}` },
      }),
    ]);
    refreshAdmin(`/admin/bookings/${id}`, "/admin/bookings", "/admin");
    return { ok: true, message: `Refund for ${b.ref} marked as done.${sentBack > 0 ? ` ${await tellRefunded(id, b.title, sentBack)}` : ""}` };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}

/** The only way a waiting card or UPI refund leaves: an admin looked at it and pressed Send refund. */
export async function sendRefundAction(_p: R, fd: FormData): Promise<R> {
  try {
    const admin = await assertAdmin();
    const pay = await db.payment.findUnique({ where: { id: String(fd.get("paymentId")) }, include: { booking: { select: { id: true, ref: true, title: true } } } });
    if (!pay) return { ok: false, message: "Payment not found." };
    const seen = Number(fd.get("amount") || NaN);
    if (!Number.isFinite(seen)) return { ok: false, message: "The refund amount is missing. Reload the page and look again." };
    const r = await sendDueRefund(pay.id, seen);
    const b = pay.booking;
    await db.adminAudit.create({ data: { actorId: admin.id, actorEmail: admin.email, action: "refund", detail: `${b.ref}: refund of ${money(seen)} ${r.ok ? "sent" : "not sent"} (${pay.merchantTxnId})` } }).catch(() => {});
    refreshAdmin(`/admin/bookings/${b.id}`, "/admin/bookings", "/admin");
    if (!r.ok) return { ok: false, message: r.error };
    return { ok: true, message: `Refund of ${money(r.amount)} for ${b.ref} sent. ${await tellRefunded(b.id, b.title, r.amount)}` };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}

/** The email customers were promised when the automatic refund failed. Says whether it went out. */
async function tellRefunded(id: string, title: string, amount: number) {
  const r = await note(id, "Refund sent", "Your refund is on its way", [`We've refunded ${money(amount)} for ${title} to your original payment method. Banks usually show it within 5 to 7 working days.`]);
  return r ? "The customer was emailed." : "We couldn't email the customer, so please let them know.";
}

const note = (...a: Parameters<typeof sendBookingNote>) =>
  sendBookingNote(...a).then((r) => r.sent, (e) => {
    console.error("[admin] email to the customer failed:", (e as Error).message);
    return false;
  });

/** The confirmation goes out while the booking is settled; this only says whether emails are working. */
const confirmationNote = () => (emailEnabled() && !mailHealth.failedAt ? "The customer has been sent the confirmation." : "The confirmation email didn't go out, so please contact the customer or use Resend confirmation later.");

const COMPANY = ["WALLET", "CREDIT"];

/**
 * What staff confirm they returned by hand: everything still held for a failed booking, but only the
 * refund that didn't go through for a cancelled one (the rest is what the supplier kept).
 */
function outstanding(b: Booking & { payments: Payment[] }) {
  // What already waited before the cancellation (such as insurance that couldn't be issued) goes back with it.
  const waiting = round2(b.payments.filter((p) => p.status === "SUCCESS").reduce((a, p) => a + p.refundDue, 0));
  let left = b.status === "FAILED" ? Infinity : Math.max(cancellationOf(b)?.refundFailed ?? 0, waiting);
  const out: { p: Payment; amount: number }[] = [];
  for (const p of b.payments) {
    if (p.status !== "SUCCESS" || COMPANY.includes(p.provider)) continue;
    // On a cancelled booking only a refund that is still marked as failed; pressing twice adds nothing.
    if (b.status !== "FAILED" && !p.refundError && !p.refundingAt && !p.refundDue) continue;
    const amount = round2(Math.min(p.amount - p.refunded, left));
    if (amount <= 0) continue;
    out.push({ p, amount });
    left = round2(left - amount);
  }
  return out;
}

export async function resendConfirmationAction(_p: R, fd: FormData): Promise<R> {
  try {
    await assertAdmin();
    const id = String(fd.get("id"));
    const b = await db.booking.findUnique({ where: { id } });
    if (!b || b.status !== "CONFIRMED") return { ok: false, message: "Only confirmed bookings can be re-sent." };
    const r = await sendBookingConfirmation(id);
    return r.sent ? { ok: true, message: `Confirmation sent to ${b.contactEmail}.` } : { ok: false, message: r.reason };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}

export async function markIssuedAction(_p: R, fd: FormData): Promise<R> {
  try {
    await assertAdmin();
    const id = String(fd.get("id"));
    const ref = await markIssued(id, String(fd.get("reason") ?? ""));
    refreshAdmin(`/admin/bookings/${id}`, "/admin/bookings", "/admin");
    return { ok: true, message: `Marked as issued with ${ref}. ${confirmationNote()}` };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}

export async function recheckSupplierAction(_p: R, fd: FormData): Promise<R> {
  try {
    await assertAdmin();
    const id = String(fd.get("id"));
    const status = await recheckSupplier(id);
    refreshAdmin(`/admin/bookings/${id}`, "/admin/bookings", "/admin");
    if (status === "CONFIRMED") return { ok: true, message: `The supplier has confirmed it. ${confirmationNote()}` };
    if (status === "FAILED") return { ok: true, message: "The supplier says it failed, so the booking is closed. If a refund is due, it waits for you to press Send refund." };
    return { ok: false, message: "The supplier still shows it as pending. Try again in a few minutes." };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}

/** Closes a customer's date change request as done or declined, with an optional note to the customer. */
export async function closeChangeRequestAction(_p: R, fd: FormData): Promise<R> {
  try {
    await assertAdmin();
    const id = String(fd.get("id"));
    const status = String(fd.get("status")) === "DECLINED" ? "DECLINED" : "DONE";
    const staffNote = String(fd.get("reason") ?? "").trim().slice(0, 500);
    const cr = await db.changeRequest.findUnique({ where: { id } });
    if (!cr || cr.status !== "OPEN") return { ok: false, message: "This request is already closed." };
    await db.changeRequest.update({ where: { id }, data: { status, staffNote: staffNote || null } });
    const told = await note(cr.bookingId, "About your date change", status === "DONE" ? "Your dates are changed" : "About your date change request", [
      status === "DONE" ? "Your date change is done. If your ticket or voucher changed, our desk sends you the new one." : "We couldn't make the date change you asked for, so your booking stays as it is.",
      ...(staffNote ? [staffNote] : []),
    ]);
    refreshAdmin(`/admin/bookings/${cr.bookingId}`, "/admin");
    return { ok: true, message: `${status === "DONE" ? "Marked as done" : "Declined"}${told ? " and the customer was emailed." : ". We couldn't email the customer, so please let them know."}` };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}

export async function holdHotelAction(_p: R, fd: FormData): Promise<R> {
  try {
    await assertAdmin();
    const id = String(fd.get("id"));
    const held = await holdHotel(id);
    refreshAdmin(`/admin/bookings/${id}`, "/admin/bookings");
    return { ok: true, message: `The room is held until ${fmtDateTime(new Date(held.until))}. Take payment before then.` };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}

export async function releaseHotelHoldAction(_p: R, fd: FormData): Promise<R> {
  try {
    await assertAdmin();
    const id = String(fd.get("id"));
    await releaseHotelHold(id);
    refreshAdmin(`/admin/bookings/${id}`, "/admin/bookings");
    return { ok: true, message: "The held room has been released." };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}
