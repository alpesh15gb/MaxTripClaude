"use server";
import { forCustomer } from "@/lib/site/customer-text";
// Server actions shared by the customer site and the corporate portal.
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import type { Booking } from "@prisma/client";
import { currentUser, CORP_ROLES, type Role } from "@/lib/auth";
import { afterReply } from "@/lib/after-reply";
import { askForApproval } from "@/lib/booking/approval-mail";
import { track, visitorId } from "@/lib/funnel";
import { db } from "@/lib/db";
import {
  applyPromo,
  BookingError,
  createCabDraft,
  createFlightDraft,
  createHotelDraft,
  createInsuranceDraft,
  removePromo,
  saveDetails,
  startCheckout,
  type Actor,
} from "@/lib/booking/service";
import { checkedSearch } from "@/lib/booking/search-schema";
import { publicOrigin } from "@/lib/site/url";
import { parseCheckout } from "@/lib/booking/checkout-schema";
import { allowLookup, findGuestBooking, forgetGuestBookings, grantGuestAccess, hasGuestAccess, lookupClient } from "@/lib/booking/guest-access";
import { allow, allowAddress } from "@/lib/rate-limit";
import { currentVisitor, takeLiveSearch } from "@/lib/search/limit";
import { SupplierError } from "@/lib/providers/types";
import { saveTravellers } from "@/lib/saved-travellers";
import { CONSENT_NEEDED, consentGiven, consentStamp } from "@/lib/legal/version";

export type ActionState = { error?: string; ok?: boolean; message?: string } | undefined;

export async function appUrl() {
  const h = await headers();
  return publicOrigin(() => {
    const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
    const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
    return `${proto}://${host}`;
  });
}

export async function currentActor(): Promise<Actor> {
  const user = await currentUser();
  const sid = await visitorId();
  // Someone from a pending or suspended company can still shop for themselves, but not for the company.
  if (user && CORP_ROLES.includes(user.role as Role) && user.companyId && user.company?.status === "ACTIVE") {
    return { userId: user.id, companyId: user.companyId, travellerUserId: user.id, channel: "CORPORATE", sessionId: sid };
  }
  return { userId: user?.id ?? null, channel: "B2C", sessionId: sid };
}

type Owned = Pick<Booking, "id" | "sessionId" | "userId" | "companyId" | "travellerUserId">;
type Viewer = Awaited<ReturnType<typeof currentUser>>;

/** A company's booking belongs to the company: only signed-in members of it, while it is active. */
function companyMember(user: Viewer, b: Owned) {
  if (!user || !b.companyId || user.companyId !== b.companyId || user.company?.status !== "ACTIVE") return false;
  return b.userId === user.id || b.travellerUserId === user.id || MANAGERS.includes(user.role);
}
const MANAGERS = ["CORP_ADMIN", "CORP_APPROVER"];

/**
 * A shopper can only see bookings they created (same browser, same account). Company bookings need a
 * sign-in; the browser that made one isn't enough, because the account may have been closed since.
 */
export async function canAccessBooking(b: Owned) {
  const user = await currentUser();
  if (user?.role === "ADMIN") return true;
  if (b.companyId) return companyMember(user, b) || hasGuestAccess(b.id);
  // The browser that made a guest booking opens it. One made while signed in needs that account, so
  // the next person at a shared computer doesn't get it.
  if ((!b.userId || b.userId === user?.id) && (await sameBrowser(b))) return true;
  if (user && (b.userId === user.id || b.travellerUserId === user.id)) return true;
  // Found through "Find a booking" with its reference and contact email or mobile.
  return hasGuestAccess(b.id);
}

async function sameBrowser(b: Pick<Booking, "sessionId">) {
  const sid = await visitorId();
  return !!b.sessionId && !!sid && b.sessionId === sid;
}

/**
 * Passport and birth details typed at checkout are shown again only to whoever entered them (same
 * browser or account), not to someone who found the booking by its reference and contact.
 */
export async function maySeePassports(b: Owned) {
  const user = await currentUser();
  if (user?.role === "ADMIN" || companyMember(user, b)) return true;
  if (b.companyId) return false;
  if (user && (b.userId === user.id || b.travellerUserId === user.id)) return true;
  return !b.userId && (await sameBrowser(b));
}

/** Starting to pay costs a gateway call and holds a promo code, so it is limited per booking and address. */
async function allowCheckout(b: Pick<Booking, "id" | "promoCode">) {
  if (!allow(`checkout:${b.id}`, 20, 10 * 60_000) || !(await allowAddress("checkout", 60, 10 * 60_000))) return false;
  // Every checkout with a code holds one of its uses for half an hour, so one address can't hold them all.
  if (!b.promoCode || (await db.promoRedemption.findUnique({ where: { bookingId: b.id }, select: { id: true } }))) return true;
  return allowAddress("promo-hold", PROMO_HOLDS, 30 * 60_000);
}
const PROMO_HOLDS = 10;
const TOO_MANY = "That's a lot of tries in a short time. Please wait a few minutes and try again.";

/**
 * Who may change or pay for a booking. For a company booking that spends the company's money, so
 * having looked it up with its reference and contact isn't enough.
 */
export async function canEditBooking(b: Owned) {
  if (!b.companyId) return canAccessBooking(b);
  const user = await currentUser();
  return user?.role === "ADMIN" || companyMember(user, b);
}

function friendly(e: unknown) {
  if (e instanceof BookingError) return forCustomer(e.message);
  if (e instanceof SupplierError) {
    if (e.forShopper !== e.message) console.warn("[booking] supplier error:", e.code, e.message);
    return forCustomer(e.forShopper);
  }
  console.error(e);
  return "Something went wrong on our side. Please try again.";
}

/**
 * Starts a booking from a selected search result.
 * Form fields: product, search (JSON), and one of priceIds | hotelId+optionId | optionId | planId.
 */
export async function startBookingAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const product = String(fd.get("product"));
  let bookingId: string;
  try {
    const raw = String(fd.get("search") ?? "");
    const actor = await currentActor();
    takeLiveSearch(await currentVisitor()); // re-checking the price is a live supplier call
    const again = { error: "Something in this search isn't right, such as the dates or the number of travellers. Please search again." };
    let b: Booking;
    if (product === "FLIGHT") {
      const search = checkedSearch(product, raw);
      if (!search) return again;
      b = await createFlightDraft(actor, search, String(fd.get("priceIds")).slice(0, 4000).split(",").filter(Boolean).slice(0, 6));
    } else if (product === "HOTEL") {
      const search = checkedSearch(product, raw);
      if (!search) return again;
      b = await createHotelDraft(actor, search, String(fd.get("hotelId")), String(fd.get("optionId")));
    } else if (product === "CAB") {
      const search = checkedSearch(product, raw);
      if (!search) return again;
      b = await createCabDraft(actor, search, String(fd.get("optionId")));
    } else if (product === "INSURANCE") {
      const search = checkedSearch(product, raw);
      if (!search) return again;
      b = await createInsuranceDraft(actor, search, String(fd.get("planId")));
    } else return { error: "Unknown product" };
    bookingId = b.id;
    await track({ product, stage: "SELECT", itemLabel: `${b.title} · ${b.subtitle ?? ""}`, itemPrice: b.total, bookingId: b.id, userId: actor.userId });
  } catch (e) {
    return { error: friendly(e) };
  }
  redirect(`/checkout/${bookingId}`);
}

/** Saves traveller details and sends the shopper to payment (or approval / wallet confirmation). Field: bookingId, payload (CheckoutInput JSON). */
export async function submitCheckoutAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const bookingId = String(fd.get("bookingId"));
  let dest: string;
  try {
    const b = await db.booking.findUnique({ where: { id: bookingId } });
    if (!b || !(await canEditBooking(b))) return { error: "Booking not found." };
    if (!(await allowCheckout(b))) return { error: TOO_MANY };
    const input = parseCheckout(String(fd.get("payload")));
    if (!input) return { error: "Something in these details couldn't be read. Please check the names, dates and contact details and try again." };
    if (!consentGiven(fd)) return { error: CONSENT_NEEDED };
    const travellerUserId = fd.get("travellerUserId") ? String(fd.get("travellerUserId")) : null;
    // Who travels decides who approves, so only the company's admins and approvers may choose someone else.
    if (travellerUserId && b.companyId && travellerUserId !== b.travellerUserId) {
      const me = await currentUser();
      const emp = me && me.companyId === b.companyId && MANAGERS.includes(me.role) ? await db.user.findFirst({ where: { id: travellerUserId, companyId: b.companyId, active: true } }) : null;
      if (emp) await db.booking.updateMany({ where: { id: b.id, status: { in: ["DRAFT", "PAYMENT_FAILED", "PENDING_PAYMENT"] }, payments: { none: { status: "SUCCESS" } } }, data: { travellerUserId: emp.id, approvedAt: null, approvedById: null, approvalNote: null } }); // someone else travelling needs a new approval
    }
    const saved = await saveDetails(bookingId, input);
    await db.booking.update({ where: { id: bookingId }, data: consentStamp() });
    const user = await currentUser();
    if (fd.get("saveTravellers") === "1") {
      if (user) await saveTravellers(user.id, input.travellers).catch((e) => console.warn("[saved-travellers]", (e as Error).message));
    }
    await track({ product: saved.product, stage: "TRAVELLERS", bookingId, email: saved.contactEmail, phone: saved.contactPhone, name: saved.contactName, itemPrice: saved.total });
    const out = await startCheckout(bookingId, await appUrl(), { payByCard: fd.get("payByCard") === "1", submittedBy: user?.id });
    if (out.kind === "redirect") {
      await track({ product: saved.product, stage: "PAYMENT", bookingId });
      dest = out.url;
    } else if (out.kind === "failed") {
      return { error: out.reason };
    } else {
      if (out.kind === "approval") await afterReply("approval-mail", () => askForApproval(bookingId));
      dest = `/booking/${bookingId}`;
    }
  } catch (e) {
    if (e instanceof BookingError && (e.code === "FARE_CHANGED" || e.code === "SEAT")) revalidatePath(`/checkout/${bookingId}`);
    return { error: friendly(e) };
  }
  redirect(dest);
}

export async function applyPromoAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const bookingId = String(fd.get("bookingId"));
  const code = String(fd.get("code") ?? "");
  if (!code.trim()) return { error: "Enter a promo code." };
  try {
    const b = await db.booking.findUnique({ where: { id: bookingId } });
    if (!b || !(await canEditBooking(b))) return { error: "Booking not found." };
    // Codes can be private, so nobody gets to try a long list of them.
    const vid = await visitorId();
    if ((vid && !allow(`promo:${vid}`, 10, 10 * 60_000)) || !(await allowAddress("promo", 40, 10 * 60_000))) return { error: TOO_MANY };
    const user = await currentUser();
    const updated = await applyPromo(bookingId, code, user?.id);
    revalidatePath(`/checkout/${bookingId}`);
    return { ok: true, message: `${updated.promoCode} applied. You save ₹${Math.round(updated.discount).toLocaleString("en-IN")}.` };
  } catch (e) {
    return { error: friendly(e) };
  }
}

export async function removePromoAction(fd: FormData) {
  const bookingId = String(fd.get("bookingId"));
  const b = await db.booking.findUnique({ where: { id: bookingId } });
  if (!b || !(await canEditBooking(b))) return;
  await removePromo(bookingId).catch((e) => {
    // Paid or changed meanwhile: the page reloads below and shows where the booking stands.
    if (!(e instanceof BookingError)) throw e;
  });
  revalidatePath(`/checkout/${bookingId}`);
}

/** Retry payment for a booking whose payment failed. */
export async function retryPaymentAction(fd: FormData) {
  const bookingId = String(fd.get("bookingId"));
  const b = await db.booking.findUnique({ where: { id: bookingId } });
  if (!b || !(await canEditBooking(b))) redirect("/");
  if (!(await allowCheckout(b))) redirect(`/booking/${bookingId}`);
  const user = await currentUser();
  const out = await startCheckout(bookingId, await appUrl(), { payByCard: fd.get("payByCard") === "1", submittedBy: user?.id }).catch((e) => {
    // The price or the promo code changed, or paying isn't possible right now: checkout shows where it stands.
    if (e instanceof BookingError || e instanceof SupplierError) return e;
    throw e;
  });
  // Only a code goes in the address: its words are on the page (RETRY_NOTE), so a link can't put any there.
  if (out instanceof Error) redirect(`/checkout/${bookingId}?why=${["FARE_CHANGED", "SEAT"].includes(out.code) ? "changed" : ["SEARCH", "FARE_GONE", "PLAN_GONE"].includes(out.code) ? "gone" : "retry"}`);
  if (out.kind === "approval") await afterReply("approval-mail", () => askForApproval(bookingId));
  redirect(out.kind === "redirect" ? out.url : `/booking/${bookingId}`);
}

/** Closes the guest bookings this browser can open. They can be found again with their reference. */
export async function forgetBookingsAction() {
  await forgetGuestBookings();
  redirect("/trips");
}

/** "Find a booking": booking reference + the email or mobile it was booked with. */
export type FindBookingState = { error?: string; errors?: Record<string, string>; fields?: { ref: string; contact: string } } | undefined;
export async function findBookingAction(_prev: FindBookingState, fd: FormData): Promise<FindBookingState> {
  const ref = String(fd.get("ref") ?? "").slice(0, 40);
  const contact = String(fd.get("contact") ?? "").slice(0, 120);
  const fields = { ref, contact };
  const errors: Record<string, string> = {};
  if (!ref.trim()) errors.ref = "Enter the booking reference from your confirmation email.";
  if (!contact.trim()) errors.contact = "Enter the email or mobile number you booked with.";
  else if (!/@/.test(contact) && contact.replace(/\D/g, "").length < 10) errors.contact = "Enter a valid email address or 10-digit mobile number.";
  if (Object.keys(errors).length) return { errors, fields };
  if (!allowLookup(await lookupClient(), ref)) return { error: "Too many tries. Please wait a few minutes and try again.", fields };
  const b = await findGuestBooking(ref, contact);
  if (!b) return { error: "We couldn't find a booking with those details. Check the reference on your confirmation email or ticket.", fields };
  if (!(await grantGuestAccess(b.id))) return { error: "Too many bookings are open on this device. Please forget them on My trips first.", fields };
  redirect(["DRAFT", "PENDING_PAYMENT", "PAYMENT_FAILED"].includes(b.status) ? `/checkout/${b.id}` : `/booking/${b.id}`);
}
