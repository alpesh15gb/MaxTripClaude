"use server";
// Tour package and visa enquiry forms, and requests for trips the desk books by hand.
import { canEditBooking } from "./booking";
import { db } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { allowEnquiry, createEnquiry, type EnquiryResult } from "@/lib/enquiry";
import { callerAddress } from "@/lib/rate-limit";

export type EnquiryState = (EnquiryResult & { values?: Record<string, string> }) | undefined;

export async function sendEnquiry(_prev: EnquiryState, form: FormData): Promise<EnquiryState> {
  const values: Record<string, string> = {};
  for (const [k, v] of form.entries()) if (typeof v === "string") values[k] = v;
  // Bots fill every field; people never see this one.
  if (values.website) return { ok: true, ref: "MP000000", kind: values.kind === "VISA" ? "VISA" : "TOUR" };
  const ip = (await callerAddress()) ?? "local";
  const user = await currentUser().catch(() => null);
  let raw: Record<string, unknown> = { ...values, flexible: values.flexible === "on", flights: values.flights === "on" };
  try {
    if (values.kind === "BOOKING") {
      const b = await db.booking.findUnique({ where: { id: values.bookingId ?? "" } });
      if (!b || !(await canEditBooking(b)) || !["DRAFT", "PENDING_PAYMENT", "PAYMENT_FAILED"].includes(b.status)) return { ok: false, errors: {}, message: "We couldn't find this trip any more. Please search again or call us.", values };
      raw = { kind: "BOOKING", name: values.name, phone: values.phone, email: values.email, notes: values.notes, consent: values.consent, bookingId: b.id, bookingRef: b.ref, product: b.product, trip: b.title.slice(0, 400), dates: (b.subtitle ?? "").slice(0, 400), price: b.total };
    }
    const res = await createEnquiry(raw, { userId: user?.id ?? null, allowed: () => allowEnquiry(ip) });
    return res.ok ? res : { ...res, values };
  } catch (e) {
    console.error("[enquiry]", e);
    return { ok: false, errors: {}, message: "We couldn't send that just now. Please try again or call us.", values };
  }
}
