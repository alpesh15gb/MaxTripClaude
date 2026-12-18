// Cancelling a confirmed booking: quote what the supplier keeps, submit the cancellation, and refund
// the customer only what the supplier actually gives back (less the booking fee and any issued policy).
// Airlines cancel asynchronously, so a flight sits in CANCELLING until the amendment is settled.
import "server-only";
import type { Booking, Payment } from "@prisma/client";
import { db } from "@/lib/db";
import { cabs, flights, hotels } from "@/lib/providers";
import type { Amendable, CancelQuote } from "@/lib/providers/types";
import { getSettings } from "@/lib/pricing";
import { money, safeJson } from "@/lib/format";
import { alertDesk } from "@/lib/alerts";
import { sendBookingNote } from "@/lib/email";
import { heldAmount, refundMoney } from "./refunds";
import type { FlightCover } from "./flight-cover";

export class CancelError extends Error {
  constructor(message: string, public code = "CANCEL") {
    super(message);
  }
}

/** The customer's side of a cancellation, worked out from the supplier's charges. */
export interface CancelPreview {
  /** Money paid to the supplier for this booking (fare and add-ons). */
  supplierPaid: number;
  /** Kept by the airline, hotel or operator. */
  supplierCharges: number;
  /** Booking fee and GST on it, which are not refunded. */
  bookingFee: number;
  /** An issued travel insurance policy, which stays valid and isn't refunded. */
  insuranceKept: number;
  /** MaxTravel's own cancellation fee (setting fee.cancellation, 0 by default). */
  ourFee: number;
  /** What goes back to the customer. */
  refund: number;
  /** Still held for this booking, before the refund. */
  held: number;
  /** The supplier's figure is an estimate (TripJack confirms it when the cancellation settles). */
  estimate: boolean;
  message?: string;
  at: string;
}

export interface CancellationRecord {
  state: "QUOTED" | "SUBMITTED" | "DONE" | "REJECTED";
  quote?: CancelPreview;
  amendmentId?: string;
  reason?: string;
  by?: "ADMIN" | "CUSTOMER";
  /** Staff chose a refund different from the quote (for example after checking TripJack). */
  refundOverride?: number;
  submittedAt?: string;
  doneAt?: string;
  refunded?: number;
  refundFailed?: number;
  message?: string;
}

type WithPayments = Booking & { payments: Payment[] };

const QUOTE_TTL_MS = 30 * 60_000;
const round = (n: number) => Math.round(n);

function providerFor(product: string): Amendable | null {
  return product === "FLIGHT" ? flights() : product === "HOTEL" ? hotels() : product === "CAB" ? cabs() : null;
}

export function cancellationOf(b: { cancellation: string | null }): CancellationRecord | null {
  return safeJson<CancellationRecord | null>(b.cancellation, null);
}

async function save(id: string, rec: CancellationRecord, status?: string) {
  await db.booking.update({ where: { id }, data: { cancellation: JSON.stringify(rec), ...(status ? { status } : {}) } });
}

/** Turns the supplier's figures into what the customer gets back. Pure, so it is easy to test. */
export function customerRefund(
  b: Pick<Booking, "total" | "convenienceFee" | "gstOnFee" | "insuranceTotal" | "supplierFare" | "addonsTotal" | "insurance">,
  held: number,
  supplier: { charges?: number; refund?: number },
  ourFee: number,
) {
  const supplierPaid = round(b.supplierFare + b.addonsTotal);
  const supplierRefund = supplier.refund !== undefined ? Math.min(supplierPaid, Math.max(0, supplier.refund)) : undefined;
  const supplierCharges = round(
    supplierRefund !== undefined ? supplierPaid - supplierRefund : Math.min(supplierPaid, Math.max(0, supplier.charges ?? supplierPaid)),
  );
  // Insurance that was bought (or is being issued) stays with the traveller; insurance never bought is
  // refunded with the rest; insurance that failed was refunded already and isn't in what is held.
  const cover = safeJson<FlightCover | null>(b.insurance, null);
  const insuranceKept = cover && (cover.status === "ISSUED" || cover.status === "PENDING") ? b.insuranceTotal : 0;
  const insuranceRefunded = cover?.status === "FAILED" ? (cover.refunded ?? b.insuranceTotal) : 0;
  const bookingFee = round(b.convenienceFee + b.gstOnFee);
  const owed = b.total - bookingFee - insuranceKept - insuranceRefunded - supplierCharges - ourFee;
  const refund = round(Math.max(0, Math.min(held, owed)));
  return { supplierPaid, supplierCharges, bookingFee, insuranceKept: round(insuranceKept), ourFee: round(ourFee), refund, held: round(held) };
}

async function ourCancelFee() {
  const s = await getSettings().catch(() => ({}) as Record<string, string>);
  return Math.max(0, Number(s["fee.cancellation"]) || 0);
}

async function load(bookingId: string): Promise<WithPayments> {
  const b = await db.booking.findUnique({ where: { id: bookingId }, include: { payments: true } });
  if (!b) throw new CancelError("Booking not found", "NOT_FOUND");
  return b;
}

/** Can this booking be cancelled online right now? Returns the reason when it can't. */
export function cancelBlocker(b: Pick<Booking, "status" | "product" | "travelDate">): string | null {
  if (b.status === "CANCELLING") return "The cancellation is already with the supplier.";
  if (b.status === "CANCELLED") return "This booking is already cancelled.";
  if (b.status !== "CONFIRMED") return "Only confirmed bookings can be cancelled online.";
  if (b.product === "INSURANCE") return "Insurance policies are cancelled by our desk. Please write to us.";
  if (b.travelDate && b.product === "FLIGHT" && b.travelDate.getTime() + 24 * 3600_000 < Date.now()) return "This trip has already happened.";
  return null;
}

/** Why a customer can't cancel online (null when they can): the general rules plus the online cut-off. */
export function selfCancelBlocker(b: Pick<Booking, "status" | "product" | "travelDate">): string | null {
  const block = cancelBlocker(b);
  if (block) return block;
  if (b.product === "FLIGHT" && b.travelDate && b.travelDate.getTime() - Date.now() < 4 * 3600_000) {
    return "Flights can be cancelled online until 4 hours before departure. Please call us now and we'll help.";
  }
  return null;
}

/** Asks the supplier what cancelling would cost now, and saves the preview on the booking. */
export async function quoteCancellation(bookingId: string): Promise<CancelPreview> {
  const b = await load(bookingId);
  const block = cancelBlocker(b);
  if (block) throw new CancelError(block, "LOCKED");
  const p = providerFor(b.product);
  const supplierPaid = round(b.supplierFare + b.addonsTotal);
  let q: CancelQuote;
  if (p?.cancelQuote) {
    try {
      q = await p.cancelQuote(b.supplierRef ?? "", { paid: supplierPaid, itinerary: safeJson(b.itinerary, undefined), travelDate: b.travelDate });
    } catch (e) {
      throw new CancelError(`We couldn't get the cancellation charges from the supplier just now (${(e as Error).message}). Please try again in a few minutes.`, "SUPPLIER");
    }
  } else {
    q = { charges: supplierPaid, refund: 0, message: "This supplier doesn't give cancellation charges online, so no refund is assumed." };
  }
  const calc = customerRefund(b, heldAmount(b.payments), q, await ourCancelFee());
  const preview: CancelPreview = { ...calc, estimate: b.product === "FLIGHT", message: q.message, at: new Date().toISOString() };
  const prev = cancellationOf(b);
  await save(b.id, { ...(prev?.state === "REJECTED" ? {} : prev ?? {}), state: "QUOTED", quote: preview });
  return preview;
}

/**
 * Cancels with the supplier and refunds what the supplier gives back. A flight's cancellation is
 * settled by the airline later: the booking then waits as CANCELLING and progressCancellations()
 * finishes it. Staff may set the refund themselves (refundOverride), capped at what is held.
 */
export async function cancelBooking(bookingId: string, opts: { reason?: string; by?: "ADMIN" | "CUSTOMER"; refundOverride?: number } = {}) {
  const b = await load(bookingId);
  const reason = opts.reason?.trim() || "Cancelled";
  // Unpaid bookings (drafts, approvals, abandoned payments) just close.
  if (b.status === "DRAFT" || b.status === "PENDING_APPROVAL" || (b.status === "PENDING_PAYMENT" && !b.payments.some((x) => x.status === "SUCCESS"))) {
    return db.booking.update({ where: { id: b.id }, data: { status: "CANCELLED", failureReason: reason } });
  }
  if (b.status === "PENDING_PAYMENT") throw new CancelError("This booking is paid and still being confirmed by the supplier. Use Refund and close instead.", "LOCKED");
  const block = cancelBlocker(b);
  if (block) throw new CancelError(block, "LOCKED");

  const prev = cancellationOf(b);
  const fresh = prev?.state === "QUOTED" && prev.quote && Date.now() - Date.parse(prev.quote.at) < QUOTE_TTL_MS;
  const quote = fresh ? prev!.quote! : await quoteCancellation(b.id);

  const p = providerFor(b.product);
  if (!p?.cancel) throw new CancelError("This booking can't be cancelled online. Please cancel it on the supplier's portal.", "UNSUPPORTED");
  const res = await p.cancel(b.supplierRef ?? "", { paid: quote.supplierPaid, itinerary: safeJson(b.itinerary, undefined), travelDate: b.travelDate });
  if (!res.ok) throw new CancelError(res.message || "The supplier could not cancel this booking. Please contact them directly.", "SUPPLIER");

  const override = opts.refundOverride !== undefined && Number.isFinite(opts.refundOverride) ? Math.max(0, round(opts.refundOverride)) : undefined;
  const rec: CancellationRecord = {
    state: "SUBMITTED",
    quote,
    amendmentId: res.amendmentId,
    reason,
    by: opts.by ?? "ADMIN",
    refundOverride: override,
    submittedAt: new Date().toISOString(),
    message: res.message,
  };
  if (res.pending) {
    await save(b.id, rec, "CANCELLING");
    await db.booking.update({ where: { id: b.id }, data: { failureReason: reason } });
    await sendBookingNote(b.id, "Cancellation requested", "Your cancellation is being processed", [
      `We've asked the ${b.product === "FLIGHT" ? "airline" : "supplier"} to cancel ${b.title}.`,
      `Based on their charges, about ${money(override ?? quote.refund)} will come back to you once they confirm. We'll email you when the refund is on its way.`,
    ]).catch((e) => console.error("cancellation email failed", e));
    return db.booking.findUniqueOrThrow({ where: { id: b.id } });
  }
  return finishCancellation(b.id, rec, { charges: res.charges, refund: res.refund });
}

/** Refunds the customer once the supplier has cancelled, and closes the booking. */
async function finishCancellation(bookingId: string, rec: CancellationRecord, supplier: { charges?: number; refund?: number }) {
  const b = await load(bookingId);
  const held = heldAmount(b.payments);
  // Prefer the supplier's settled figures; fall back to the quote.
  const settled = supplier.refund !== undefined || supplier.charges !== undefined;
  const calc = settled ? customerRefund(b, held, supplier, rec.quote?.ourFee ?? (await ourCancelFee())) : null;
  const amount = Math.min(held, rec.refundOverride ?? calc?.refund ?? rec.quote?.refund ?? 0);
  const out = amount > 0 ? await refundMoney(b.id, `Refund for cancelled booking ${b.ref}`, amount) : { refunded: 0, failed: 0, errors: [] };
  const next: CancellationRecord = {
    ...rec,
    state: "DONE",
    quote: calc ? { ...(rec.quote as CancelPreview), ...calc, estimate: false, at: new Date().toISOString() } : rec.quote,
    doneAt: new Date().toISOString(),
    refunded: out.refunded,
    refundFailed: out.failed || undefined,
  };
  await save(b.id, next, "CANCELLED");
  await db.booking.update({ where: { id: b.id }, data: { failureReason: rec.reason ?? "Cancelled" } });
  const paras =
    out.refunded > 0
      ? [`${b.title} is cancelled.`, `We've refunded ${money(out.refunded)} to your original payment method. Banks usually show it within 5 to 7 working days.`]
      : out.failed > 0
        ? [`${b.title} is cancelled.`, `Your refund of ${money(out.failed)} is being processed by our desk. We'll email you once it is sent.`]
        : [`${b.title} is cancelled.`, "Under the fare and booking rules, no amount is refundable for this cancellation."];
  await sendBookingNote(b.id, "Booking cancelled", "Your booking is cancelled", paras).catch((e) => console.error("cancellation email failed", e));
  return db.booking.findUniqueOrThrow({ where: { id: b.id } });
}

/**
 * Background job: asks the supplier about cancellations still in progress. Settled ones are refunded
 * from the supplier's own refund figure; rejected ones go back to confirmed and the desk is told.
 */
export async function progressCancellations() {
  const list = await db.booking.findMany({ where: { status: "CANCELLING" }, take: 50 });
  let done = 0;
  for (const b of list) {
    const rec = cancellationOf(b);
    if (!rec) continue;
    const p = providerFor(b.product);
    try {
      const s = p?.cancelStatus ? await p.cancelStatus(b.supplierRef ?? "", rec.amendmentId) : { state: "PENDING" as const };
      if (s.state === "DONE") {
        await finishCancellation(b.id, rec, { charges: s.charges, refund: s.refund });
        done++;
      } else if (s.state === "REJECTED") {
        await save(b.id, { ...rec, state: "REJECTED", message: s.message }, "CONFIRMED");
        await alertDesk(`cancel-rejected:${b.id}`, `Cancellation rejected for ${b.ref}`, [
          `The supplier rejected the cancellation of ${b.ref} (${b.title}).`,
          `Reason: ${s.message || "not given"}`,
          "The booking is back to confirmed. Nothing was refunded. Please contact the customer.",
        ]);
      } else if (rec.submittedAt && Date.now() - Date.parse(rec.submittedAt) > 48 * 3600_000) {
        await alertDesk(`cancel-slow:${b.id}`, `Cancellation still open for ${b.ref}`, [
          `The cancellation of ${b.ref} (${b.title}) was sent ${rec.submittedAt.slice(0, 16).replace("T", " ")} UTC and isn't settled yet.`,
          "Please check it on TripJack.",
        ], { everyMinutes: 24 * 60 });
      }
    } catch (e) {
      console.warn(`[cancel] ${b.ref}: status check failed`, (e as Error).message);
    }
  }
  return { checked: list.length, done };
}
