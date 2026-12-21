"use server";
import { forCustomer } from "@/lib/site/customer-text";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { canAccessBooking } from "@/app/actions/booking";
import { CancelError, selfCancelBlocker, cancelBooking, quoteCancellation } from "@/lib/booking/cancellation";
import { customerCancelPreview, type CustomerCancelPreview } from "@/lib/booking/customer-price";
import { alertDesk } from "@/lib/alerts";
import { sendBookingNote } from "@/lib/email";
import { fmtDate } from "@/lib/format";
import { SupplierError } from "@/lib/providers/types";

// What a customer can do with their own booking: see what cancelling costs, cancel, or ask for a
// date change. Each action checks that this visitor may see the booking.

async function ownBooking(id: string) {
  const b = await db.booking.findUnique({ where: { id }, include: { payments: true } });
  if (!b || !(await canAccessBooking(b))) return null;
  return b;
}

const friendly = (e: unknown) => {
  if (e instanceof CancelError || e instanceof SupplierError) return forCustomer(e.message);
  console.error("[self-cancel]", e);
  return "Something went wrong on our side. Please try again, or call us.";
};

export type QuoteState = { ok: true; preview: CustomerCancelPreview } | { ok: false; error: string };

export async function quoteMyCancellationAction(bookingId: string): Promise<QuoteState> {
  const b = await ownBooking(bookingId);
  if (!b) return { ok: false, error: "We couldn't find this booking." };
  const block = selfCancelBlocker(b);
  if (block) return { ok: false, error: block };
  try {
    return { ok: true, preview: customerCancelPreview(await quoteCancellation(b.id)) };
  } catch (e) {
    return { ok: false, error: friendly(e) };
  }
}

export type CancelState = { ok: true; pending: boolean } | { ok: false; error: string };

export async function cancelMyBookingAction(bookingId: string, reason: string): Promise<CancelState> {
  const b = await ownBooking(bookingId);
  if (!b) return { ok: false, error: "We couldn't find this booking." };
  const block = selfCancelBlocker(b);
  if (block) return { ok: false, error: block };
  try {
    const after = await cancelBooking(b.id, { by: "CUSTOMER", reason: `Cancelled by customer${reason.trim() ? `: ${reason.trim().slice(0, 200)}` : ""}` });
    revalidatePath(`/booking/${b.id}`);
    return { ok: true, pending: after.status === "CANCELLING" };
  } catch (e) {
    return { ok: false, error: friendly(e) };
  }
}

export type ChangeState = { ok: true } | { ok: false; error: string } | undefined;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export async function requestDateChangeAction(bookingId: string, _prev: ChangeState, fd: FormData): Promise<ChangeState> {
  const b = await ownBooking(bookingId);
  if (!b) return { ok: false, error: "We couldn't find this booking." };
  if (b.status !== "CONFIRMED" || (b.product !== "FLIGHT" && b.product !== "HOTEL")) return { ok: false, error: "Date changes can be asked for on confirmed flights and hotels." };
  const date = String(fd.get("date") ?? "");
  const returnDate = String(fd.get("returnDate") ?? "");
  const note = String(fd.get("note") ?? "").trim().slice(0, 500);
  if (!DAY.test(date)) return { ok: false, error: "Choose the new date." };
  if (returnDate && !DAY.test(returnDate)) return { ok: false, error: "Choose a valid return date." };
  if (new Date(`${date}T00:00:00+05:30`).getTime() < Date.now() - 24 * 3600_000) return { ok: false, error: "Choose a date from today onwards." };
  if (returnDate && returnDate < date) return { ok: false, error: b.product === "HOTEL" ? "Check-out must be after check-in." : "The return date must be after the new travel date." };
  const open = await db.changeRequest.count({ where: { bookingId: b.id, status: "OPEN" } });
  if (open >= 2) return { ok: false, error: "We already have your change request and will call you shortly." };

  await db.changeRequest.create({ data: { bookingId: b.id, kind: "DATE_CHANGE", details: JSON.stringify({ date, returnDate: returnDate || null, note }) } });
  const label = b.product === "HOTEL" ? `${fmtDate(date)}${returnDate ? ` to ${fmtDate(returnDate)}` : ""}` : `${fmtDate(date)}${returnDate ? `, return ${fmtDate(returnDate)}` : ""}`;
  await alertDesk(`change:${b.id}:${date}`, `Date change asked: ${b.ref}`, [`${b.title}`, `New dates: ${label}`, ...(note ? [`Note: ${note}`] : []), `Contact: ${b.contactName ?? ""} ${b.contactPhone ?? ""} ${b.contactEmail ?? ""}`], { everyMinutes: 60 }).catch(() => {});
  await sendBookingNote(b.id, "Date change request received", "We've got your date change request", [
    `You asked to move ${b.title} to ${label}.`,
    `Nothing has changed yet. We'll check the ${b.product === "FLIGHT" ? "airline's change fee and fare difference" : "hotel's availability and price"} and contact you with the cost before we change anything.`,
  ]).catch(() => {});
  revalidatePath(`/booking/${b.id}`);
  return { ok: true };
}
