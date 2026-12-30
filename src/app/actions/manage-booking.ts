"use server";
import { SELF_CANCEL } from "@/lib/site/offer";
import { forCustomer } from "@/lib/site/customer-text";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { canEditBooking } from "@/app/actions/booking";
import { allow } from "@/lib/rate-limit";
import { CancelError, cancellationOf, selfCancelBlocker, cancelBooking, quoteCancellation } from "@/lib/booking/cancellation";
import { customerCancelPreview, type CustomerCancelPreview } from "@/lib/booking/customer-price";
import { alertDesk } from "@/lib/alerts";
import { sendBookingNote } from "@/lib/email";
import { fmtDate, money } from "@/lib/format";
import { SupplierError } from "@/lib/providers/types";

/** Shown instead of the Cancel button, and the answer to an old page that still has one. */
const ASK_DESK = "To cancel this booking, please call or email us. We'll tell you the charges and your refund first.";

// What a customer can do with their own booking: see what cancelling costs, cancel, or ask for a
// date change. Each action checks that this visitor may change the booking: for a company's booking that
// takes a sign-in, finding it by reference isn't enough.

async function ownBooking(id: string) {
  const b = await db.booking.findUnique({ where: { id }, include: { payments: true } });
  if (!b || !(await canEditBooking(b))) return null;
  return b;
}

const friendly = (e: unknown) => {
  if (e instanceof CancelError) return forCustomer(e.message);
  if (e instanceof SupplierError) {
    if (e.forShopper !== e.message) console.warn("[manage] supplier error:", e.code, e.message);
    return forCustomer(e.forShopper);
  }
  console.error("[self-cancel]", e);
  return "Something went wrong on our side. Please try again, or call us.";
};

export type QuoteState = { ok: true; preview: CustomerCancelPreview } | { ok: false; error: string };

export async function quoteMyCancellationAction(bookingId: string): Promise<QuoteState> {
  const b = await ownBooking(bookingId);
  if (!b) return { ok: false, error: "We couldn't find this booking." };
  const block = SELF_CANCEL ? selfCancelBlocker(b) : ASK_DESK;
  if (block) return { ok: false, error: block };
  if (!allow(`cancel-quote:${b.id}`, 10, 10 * 60_000)) return { ok: false, error: "Please wait a few minutes before checking again, or call us." };
  try {
    return { ok: true, preview: customerCancelPreview(await quoteCancellation(b.id)) };
  } catch (e) {
    return { ok: false, error: friendly(e) };
  }
}

export type CancelState = { ok: true; message: string } | { ok: false; error: string; changed?: boolean };

export async function cancelMyBookingAction(bookingId: string, reason: string): Promise<CancelState> {
  const b = await ownBooking(bookingId);
  if (!b) return { ok: false, error: "We couldn't find this booking." };
  const block = SELF_CANCEL ? selfCancelBlocker(b) : ASK_DESK;
  if (block) return { ok: false, error: block };
  try {
    const after = await cancelBooking(b.id, { by: "CUSTOMER", reason: `Cancelled by customer${reason.trim() ? `: ${plain(reason, 200)}` : ""}` });
    revalidatePath(`/booking/${b.id}`);
    const c = cancellationOf(after);
    const message =
      after.status === "CANCELLING"
        ? `We've asked the ${b.product === "FLIGHT" ? "airline" : "supplier"} to cancel. We'll email you when they confirm.`
        : c?.refundFailed
          ? `Your booking is cancelled. Our desk is sending your refund of ${money(c.refundFailed)} and will email you once it is on its way.`
          : c?.refunded
            ? `Your booking is cancelled and your refund of ${money(c.refunded)} is on its way.`
            : "Your booking is cancelled. Under its fare and booking rules, no amount is refundable.";
    return { ok: true, message };
  } catch (e) {
    return { ok: false, error: friendly(e), changed: e instanceof CancelError && e.code === "QUOTE_CHANGED" };
  }
}

/** Free text from the browser on one line. */
const plain = (s: unknown, max: number) => String(s ?? "").replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ").trim().slice(0, max);

export type ChangeState = { ok: true } | { ok: false; error: string } | undefined;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export async function requestDateChangeAction(bookingId: string, _prev: ChangeState, fd: FormData): Promise<ChangeState> {
  const b = await ownBooking(bookingId);
  if (!b) return { ok: false, error: "We couldn't find this booking." };
  if (b.status !== "CONFIRMED" || (b.product !== "FLIGHT" && b.product !== "HOTEL")) return { ok: false, error: "Date changes can be asked for on confirmed flights and hotels." };
  const date = String(fd.get("date") ?? "");
  const returnDate = String(fd.get("returnDate") ?? "");
  const note = plain(fd.get("note"), 500);
  if (!DAY.test(date)) return { ok: false, error: "Choose the new date." };
  if (returnDate && !DAY.test(returnDate)) return { ok: false, error: "Choose a valid return date." };
  if (new Date(`${date}T00:00:00+05:30`).getTime() < Date.now() - 24 * 3600_000) return { ok: false, error: "Choose a date from today onwards." };
  if (returnDate && returnDate < date) return { ok: false, error: b.product === "HOTEL" ? "Check-out must be after check-in." : "The return date must be after the new travel date." };
  const added = await db.$transaction(async (tx) => {
    // Writing the booking first makes requests sent at the same moment wait for each other.
    await tx.booking.update({ where: { id: b.id }, data: { updatedAt: new Date() } });
    if ((await tx.changeRequest.count({ where: { bookingId: b.id, status: "OPEN" } })) >= 2) return false;
    await tx.changeRequest.create({ data: { bookingId: b.id, kind: "DATE_CHANGE", details: JSON.stringify({ date, returnDate: returnDate || null, note }) } });
    return true;
  });
  if (!added) return { ok: false, error: "We already have your change request and will call you shortly." };
  const label = b.product === "HOTEL" ? `${fmtDate(date)}${returnDate ? ` to ${fmtDate(returnDate)}` : ""}` : `${fmtDate(date)}${returnDate ? `, return ${fmtDate(returnDate)}` : ""}`;
  await alertDesk(`change:${b.id}:${date}`, `Date change asked: ${b.ref}`, [`${b.title}`, `New dates: ${label}`, ...(note ? [`Note: ${note}`] : []), `Contact: ${b.contactName ?? ""} ${b.contactPhone ?? ""} ${b.contactEmail ?? ""}`], { everyMinutes: 60 }).catch(() => {});
  await sendBookingNote(b.id, "Date change request received", "We've got your date change request", [
    `You asked to move ${b.title} to ${label}.`,
    `Nothing has changed yet. We'll check the ${b.product === "FLIGHT" ? "airline's change fee and fare difference" : "hotel's availability and price"} and contact you with the cost before we change anything.`,
  ]).catch(() => {});
  revalidatePath(`/booking/${b.id}`);
  return { ok: true };
}
