"use server";
import type { Booking, Payment } from "@prisma/client";
import { db } from "@/lib/db";
import { fulfill, fullyPaid, markIssued, recheckSupplier, refundAndClose } from "@/lib/booking/service";
import { cancelBooking, cancellationOf, quoteCancellation } from "@/lib/booking/cancellation";
import { takePromo } from "@/lib/booking/promos";
import { refundMoney } from "@/lib/booking/refunds";
import { money, round2 } from "@/lib/format";
import { fmtDateTime } from "@/lib/format";
import { sendBookingConfirmation, sendBookingNote } from "@/lib/email";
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
    if (after.status === "CANCELLING") return { ok: true, message: `${b.ref} cancellation sent to the supplier. The refund goes out once they confirm.` };
    return { ok: true, message: `${b.ref} cancelled.` };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}

export async function refundAndCloseAction(_p: R, fd: FormData): Promise<R> {
  try {
    const admin = await assertAdmin();
    const id = String(fd.get("id"));
    const reason = String(fd.get("reason") ?? "").trim();
    const out = await refundAndClose(id, `Refunded and closed by admin (${admin.name})${reason ? `: ${reason}` : ""}`);
    refreshAdmin(`/admin/bookings/${id}`, "/admin/bookings", "/admin");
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
    // Claim it first, so two clicks (or two people) can't book it twice.
    // The promo code's use was given back when it failed, so it has to be free to take again.
    const claimed = await db.$transaction(async (tx) => {
      const w = await tx.booking.updateMany({ where: { id, status: "FAILED", payments: { none: { status: "SUCCESS", refundingAt: { not: null } } } }, data: { status: "PENDING_PAYMENT" } });
      if (!w.count) return "Someone is already retrying this booking.";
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
    if (res.kind === "confirmed") return { ok: true, message: `${b.ref} is now confirmed with the supplier.` };
    return { ok: false, message: res.kind === "failed" ? `Supplier still couldn't confirm: ${res.reason}. The payment has been refunded.` : "Retry didn't complete." };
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
    if (!closed && !unmatched.length) return { ok: false, message: "Only failed or cancelled bookings have refunds to verify." };
    // Company wallet and credit money is ours to give back: send it, instead of only noting that it was.
    const owed = b.payments.filter((p) => p.status === "SUCCESS" && COMPANY.includes(p.provider) && (b.status === "FAILED" || p.refundError));
    if (closed && owed.length) {
      const out = await refundMoney(id, `Refund for ${b.ref}`, b.status === "FAILED" ? undefined : (cancellationOf(b)?.refundFailed ?? 0));
      refreshAdmin(`/admin/bookings/${id}`, "/admin/bookings", "/admin");
      if (out.failed > 0) return { ok: false, message: `${money(out.failed)} couldn't be returned to the company: ${out.errors.join("; ")}` };
    }
    // Money that never fitted the booking can be marked at any time; the booking's own payment only once it is closed.
    const returned = unmatched.map((p) =>
      db.payment.updateMany({ where: { id: p.id, status: "CAPTURED_MISMATCH" }, data: { status: "REFUNDED", refunded: p.captured ?? p.amount, refundError: null, refundingAt: null, note: `${p.note ? p.note + " · " : ""}${REFUND_MARK} ${admin.name} on ${fmtDateTime(new Date())}${note ? ` (${note})` : ""}` } }),
    );
    if (!closed) {
      await db.$transaction(returned);
      refreshAdmin(`/admin/bookings/${id}`, "/admin/bookings", "/admin");
      return { ok: true, message: `The unmatched payment on ${b.ref} is marked as refunded.` };
    }
    await db.$transaction([
      ...returned,
      ...outstanding(b).map(({ p, amount }) => {
        const refunded = round2(p.refunded + amount);
        return db.payment.updateMany({ where: { id: p.id, status: "SUCCESS", refunded: p.refunded }, data: { status: refunded >= p.amount - 0.5 ? "REFUNDED" : "SUCCESS", refunded, refundError: null, refundingAt: null } });
      }),
      db.booking.update({
        where: { id },
        data: { refundVerifiedAt: new Date(), refundVerifiedBy: admin.id, failureReason: `${b.failureReason ? b.failureReason + " · " : ""}${REFUND_MARK} ${admin.name} on ${fmtDateTime(new Date())}${note ? ` (${note})` : ""}` },
      }),
    ]);
    refreshAdmin(`/admin/bookings/${id}`, "/admin/bookings", "/admin");
    return { ok: true, message: `Refund for ${b.ref} marked as done.` };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}

const COMPANY = ["WALLET", "CREDIT"];

/**
 * What staff confirm they returned by hand: everything still held for a failed booking, but only the
 * refund that didn't go through for a cancelled one (the rest is what the supplier kept).
 */
function outstanding(b: Booking & { payments: Payment[] }) {
  let left = b.status === "FAILED" ? Infinity : (cancellationOf(b)?.refundFailed ?? 0);
  const out: { p: Payment; amount: number }[] = [];
  for (const p of b.payments) {
    if (p.status !== "SUCCESS" || COMPANY.includes(p.provider)) continue;
    // On a cancelled booking only a refund that is still marked as failed; pressing twice adds nothing.
    if (b.status !== "FAILED" && !p.refundError && !p.refundingAt) continue;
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
    return { ok: true, message: `Marked as issued with ${ref}. The customer has been sent the confirmation.` };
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
    if (status === "CONFIRMED") return { ok: true, message: "The supplier has confirmed it. The customer has been sent the confirmation." };
    if (status === "FAILED") return { ok: true, message: "The supplier says it failed, so the booking is closed and the customer refunded." };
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
    const note = String(fd.get("reason") ?? "").trim().slice(0, 500);
    const cr = await db.changeRequest.findUnique({ where: { id } });
    if (!cr || cr.status !== "OPEN") return { ok: false, message: "This request is already closed." };
    await db.changeRequest.update({ where: { id }, data: { status, staffNote: note || null } });
    if (status === "DECLINED" && note) {
      await sendBookingNote(cr.bookingId, "About your date change", "About your date change request", [note]).catch(() => {});
    }
    refreshAdmin(`/admin/bookings/${cr.bookingId}`, "/admin");
    return { ok: true, message: status === "DONE" ? "Marked as done." : note ? "Declined and the customer was emailed." : "Declined." };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}
