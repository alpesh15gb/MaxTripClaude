"use server";
import { db } from "@/lib/db";
import { cancelBooking, fulfill, markIssued, recheckSupplier } from "@/lib/booking/service";
import { fmtDateTime } from "@/lib/format";
import { sendBookingConfirmation } from "@/lib/email";
import { assertAdmin, errMsg, refreshAdmin } from "../guard";
import { REFUND_MARK } from "../constants";

type R = { ok: boolean; message?: string } | null;

export async function cancelBookingAction(_p: R, fd: FormData): Promise<R> {
  try {
    const admin = await assertAdmin();
    const id = String(fd.get("id"));
    const reason = String(fd.get("reason") ?? "").trim();
    const b = await db.booking.findUnique({ where: { id } });
    if (!b) return { ok: false, message: "Booking not found." };
    if (["CANCELLED", "REJECTED", "FAILED"].includes(b.status)) return { ok: false, message: "This booking is already closed." };
    await cancelBooking(id, `Cancelled by admin (${admin.name})${reason ? `: ${reason}` : ""}`);
    refreshAdmin(`/admin/bookings/${id}`, "/admin/bookings");
    return { ok: true, message: b.status === "CONFIRMED" ? `${b.ref} cancelled. A refund was started to the original payment method.` : `${b.ref} cancelled.` };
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
    if (!["FAILED", "CANCELLED"].includes(b.status)) return { ok: false, message: "Only failed or cancelled bookings have refunds to verify." };
    await db.$transaction([
      db.payment.updateMany({ where: { bookingId: id, status: "SUCCESS" }, data: { status: "REFUNDED" } }),
      db.booking.update({
        where: { id },
        data: { failureReason: `${b.failureReason ? b.failureReason + " · " : ""}${REFUND_MARK} ${admin.name} on ${fmtDateTime(new Date())}${note ? ` (${note})` : ""}` },
      }),
    ]);
    refreshAdmin(`/admin/bookings/${id}`, "/admin/bookings", "/admin");
    return { ok: true, message: `Refund for ${b.ref} marked as done.` };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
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
    return status === "CONFIRMED" ? { ok: true, message: "The supplier has confirmed it. The customer has been sent the confirmation." } : { ok: false, message: "The supplier still shows it as pending. Try again in a few minutes." };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}
