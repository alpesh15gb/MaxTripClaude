// Booking orchestration: draft -> details -> (approval) -> payment -> supplier booking -> confirmed.
// Pure server code; UI calls it through server actions in src/app/actions.
import { createHash, randomBytes, randomInt } from "node:crypto";
import type { Booking, Company, Payment, Prisma, TravelPolicy } from "@prisma/client";
import { db } from "@/lib/db";
import { amendableFor, cabs, flights, hotels, insurance, supplierMode, supplierOf } from "@/lib/providers";
import { sold } from "@/lib/booking/search-schema";
import { airportOf } from "@/lib/airports";
import { cityOfPlace } from "@/lib/city-names";
import { isDomestic, CITY_BY_CODE } from "@/lib/providers/mock/data";
import type { BookResult, CabSearch, FlightSearch, HotelSearch, InsuranceSearch, Product } from "@/lib/providers/types";
import { isUncertain, searchLegs, SupplierError, tripRoute, tripWays, type FlightLegQuery, type FlightSegment } from "@/lib/providers/types";
import { alertDesk } from "@/lib/alerts";
import { activeRules, computeTotal, evaluatePromo, feeFor, markupFor, pickRule, type PricingContext } from "@/lib/pricing";
import { gateway, gatewayFor, modeProblem, paidButNotReal, paymentMode, supplierIsLive, testPayment, type CallbackResult } from "@/lib/payments";
import { phonepeResult } from "@/lib/payments/phonepe";
import { currentVisitor } from "@/lib/search/limit";
import { isEmailAddress } from "@/lib/email-address";
import { completeJourney } from "@/lib/funnel";
import { sendBookingConfirmation, sendBookingNote } from "@/lib/email";
import { sendBookingMessages } from "@/lib/messaging";
import { fmtDate, money, nightsBetween, parseDay, safeJson, toDay } from "@/lib/format";
import type { CheckoutInput, Itinerary, SelectedAddon, Traveller } from "./types";
import { needsApproval, policyViolations } from "./policy";
import { pricedFor, quotedFares, rematchPriceIds, rememberQuoted, shownNet } from "@/lib/search/flights";
import { offlineReason } from "./sales";
import { GSTIN_ERROR, validGstin } from "@/lib/gstin";
import { policyStatus } from "@/lib/providers/tripsafe/live";
import { ageOn, coverSearchFor, defaultAges, priceCover, quoteCover, type FlightCover } from "./flight-cover";
import { checkSeats, SeatError, seatMapsFor, seatsByTraveller } from "./seats";
import { heldAmount, refundMismatch, refundMoney } from "./refunds";
import { customerPrice } from "./customer-price";
import { ensureInvoiceNo } from "./invoice";
import { tooLate } from "./trip-time";
import { mailboxKey, PAID, releasePromo, sameShopper, takePromo } from "./promos";

export interface Actor {
  userId?: string | null;
  companyId?: string | null;
  travellerUserId?: string | null;
  channel: "B2C" | "CORPORATE";
  sessionId?: string | null;
}

export class BookingError extends Error {
  constructor(message: string, public code = "BOOKING_ERROR") {
    super(message);
  }
}

const REF_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function newRef() {
  let s = "MT";
  for (let i = 0; i < 8; i++) s += REF_CHARS[randomInt(REF_CHARS.length)];
  return s;
}
// Can't be guessed from the time or from another payment's id. Under Razorpay's 40-character receipt limit.
const newTxnId = () => `MTX${Date.now().toString(36).toUpperCase()}${randomBytes(8).toString("hex").toUpperCase()}`;

/** A supplier price that can be sold. Zero, negative or unreadable amounts never become a booking. */
function assertNet(net: number) {
  if (!Number.isFinite(net) || net <= 0) throw new BookingError("We couldn't get a valid price for this just now. Please search again.", "PRICE");
}

async function priceDraft(product: Product, net: number, ctx: PricingContext) {
  assertNet(net);
  const rules = await activeRules();
  const rule = pickRule(rules, ctx);
  const markup = markupFor(net, rule);
  const { fee, gstRate } = await feeFor(product, ctx.channel);
  const b = computeTotal({ supplierFare: net, markup, addonsTotal: 0, convenienceFee: fee, gstRate, discount: 0 });
  return { ...b, markupRuleId: rule?.id ?? null };
}

async function createDraft(actor: Actor, data: {
  product: Product;
  supplierRef: string;
  supplierItemId?: string;
  title: string;
  subtitle: string;
  travelDate?: Date;
  endDate?: Date;
  itinerary: Itinerary;
  net: number;
  ctx: Omit<PricingContext, "channel" | "companyId" | "product">;
}) {
  const p = await priceDraft(data.product, data.net, { ...data.ctx, product: data.product, channel: actor.channel, companyId: actor.companyId });
  return db.booking.create({
    data: {
      ref: newRef(),
      product: data.product,
      channel: actor.channel,
      userId: actor.userId ?? undefined,
      companyId: actor.companyId ?? undefined,
      travellerUserId: actor.travellerUserId ?? undefined,
      sessionId: actor.sessionId ?? undefined,
      supplier: supplierMode(),
      supplierRef: data.supplierRef,
      supplierItemId: data.supplierItemId,
      title: data.title,
      subtitle: data.subtitle,
      travelDate: data.travelDate,
      endDate: data.endDate,
      itinerary: JSON.stringify(data.itinerary),
      supplierFare: p.supplierFare,
      markup: p.markup,
      convenienceFee: p.convenienceFee,
      gstOnFee: p.gstOnFee,
      total: p.total,
      markupRuleId: p.markupRuleId,
    },
  });
}

/* ---------------- Drafts per product ---------------- */

/**
 * Re-prices the picked fare with the supplier. Search results may come from the short-lived search cache,
 * so an expired price id is found again in a fresh search, and any difference from the price the shopper
 * saw is shown as a price change before they pay.
 */
async function reviewFlight(search: FlightSearch, priceIds: string[]) {
  // One fare for the whole trip, or one for each flight of it.
  if (!priceIds.length || priceIds.length > searchLegs(search).length) throw new BookingError("Please pick a flight first.");
  // The fare must have been quoted for exactly these travellers, dates and cabin.
  // An id we don't remember says nothing about what it was quoted for, so it needs a new search too.
  if (priceIds.some((id) => shownNet(id) === undefined)) throw new BookingError("This fare is no longer available. Please search again and pick a flight.", "SEARCH");
  if (!priceIds.every((id) => pricedFor(id, search))) throw new BookingError("This fare doesn't match your search. Please search again.", "SEARCH");
  const shown = priceIds.map(shownNet);
  try {
    const r = await flights().review(priceIds, search);
    assertSameTrip(r.option, search);
    return { r, priceIds, shown };
  } catch (e) {
    if (!(e instanceof SupplierError) || e.code === "CONFIG") throw e;
    const again = await rematchPriceIds(search, priceIds, await currentVisitor()).catch((x) => {
      if (x instanceof SupplierError && x.code === "SEARCH_LIMIT") throw x;
      return null;
    });
    if (!again) throw new SupplierError("This fare is no longer available. Please pick a flight again from the refreshed results.", "FARE_GONE");
    const r = await flights().review(again, search);
    assertSameTrip(r.option, search);
    return { r, priceIds: again, shown };
  }
}

/** The reviewed flights have to be the route and dates of the search: policy and pricing go by those. */
function assertSameTrip(option: { segments: FlightSegment[] }, q: FlightSearch) {
  const s = option.segments;
  if (q.legs) return assertSameLegs(s, q.legs);
  const back = q.returnDate ? s.findIndex((x, i) => i > 0 && x.from === q.to && s[i - 1].to === q.to && x.depart.slice(0, 10) === q.returnDate) : -1;
  const lastOut = q.returnDate ? s[back - 1] : s.at(-1);
  const ok = s[0]?.from === q.from && s[0].depart.slice(0, 10) === q.date && lastOut?.to === q.to && (!q.returnDate || (back > 0 && s.at(-1)?.to === q.from));
  if (!ok) throw new BookingError("These flights don't match your search. Please search again.", "SEARCH");
  // Both times are on the clock of the city they turn round in.
  if (q.returnDate && s[back].depart <= s[back - 1].arrive) throw new BookingError("The return flight leaves before you arrive. Please pick a later return flight.", "OVERLAP");
}

function assertSameLegs(segments: FlightSegment[], legs: FlightLegQuery[]) {
  const ways = tripWays(segments);
  const ok =
    ways.length === legs.length &&
    legs.every((l, i) => ways[i][0].from === l.from && ways[i][0].depart.slice(0, 10) === l.date && ways[i].at(-1)!.to === l.to);
  if (!ok) throw new BookingError("These flights don't match your search. Please search again.", "SEARCH");
  const clash = ways.findIndex((w, i) => i > 0 && w[0].depart <= ways[i - 1].at(-1)!.arrive);
  if (clash > 0) throw new BookingError(`Flight ${clash + 1} leaves before flight ${clash} lands. Please pick a later one.`, "OVERLAP");
}

const sessionEnd = (seconds: number) => new Date(Date.now() + Math.min(3600, Math.max(60, seconds || 900)) * 1000).toISOString();

/**
 * The supplier holds a reviewed fare for a limited time. If the shopper took longer than that, check the
 * fare again before taking any money: same price → carry on with the new hold; new price → update the
 * booking and ask them to look at the new total first.
 */
async function renewFlightHold(b: Booking, it: Extract<Itinerary, { kind: "FLIGHT" }>) {
  if (!it.sessionExpiresAt || Date.parse(it.sessionExpiresAt) > Date.now() + 30_000) return;
  const { r, next, priceIds, extras: seats } = await reviewAgain(b, it);
  const seatPatch = seats ? { addons: JSON.stringify(seats.addons), travellers: JSON.stringify(seats.travellers) } : {};
  const seatNote =
    (seats?.dropped.length
      ? ` ${seats.dropped.length > 1 ? `Seats ${seats.dropped.join(", ")} were` : `Seat ${seats.dropped[0]} was`} taken in the meantime, so we removed ${seats.dropped.length > 1 ? "them" : "it"}. You can pick another seat or carry on without one.`
      : "") + (seats?.gone.length ? ` The airline no longer offers ${seats.gone.join(", ")} on this fare, so we removed ${seats.gone.length > 1 ? "them" : "it"}.` : "");
  if (Math.abs(r.total - b.supplierFare) < 1) {
    const seatsMoved = !!seats && Math.abs(seats.addonsTotal - b.addonsTotal) >= 1;
    const totals = seatsMoved ? await recompute(b, { addonsTotal: seats!.addonsTotal }) : {};
    await writeEdit(b, { supplierRef: r.supplierRef, supplierItemId: priceIds.join(","), itinerary: JSON.stringify(next), ...seatPatch, ...totals });
    if (seatNote) throw new BookingError(seatNote.trim(), "SEAT");
    if (seatsMoved) throw new BookingError("The airline changed the price of the extras you picked. Please check the new total and pay again.", "FARE_CHANGED");
    return;
  }
  const rule = b.markupRuleId ? await db.markupRule.findUnique({ where: { id: b.markupRuleId } }) : null;
  const markup = rule ? markupFor(r.total, rule) : b.markup;
  next.priceChanged = { from: b.supplierFare, to: r.total };
  const totals = await recompute({ ...b, supplierFare: r.total, markup }, seats ? { addonsTotal: seats.addonsTotal } : {});
  const saved = await writeEdit(b, { supplierRef: r.supplierRef, supplierItemId: priceIds.join(","), itinerary: JSON.stringify(next), supplierFare: r.total, markup, ...seatPatch, ...totals });
  const diff = r.total - b.supplierFare;
  throw new BookingError(
    `The airline ${diff > 0 ? "raised" : "lowered"} this fare since you picked it. Your total is now ${money(saved.total)} instead of ${money(b.total)}. Please check it and pay again.${seatNote}`,
    "FARE_CHANGED",
  );
}

type FlightItinerary = Extract<Itinerary, { kind: "FLIGHT" }>;

/** Asks the supplier for a new hold on the same flights, with the extras the traveller picked carried over to it. */
async function reviewAgain(b: Booking, it: FlightItinerary) {
  rememberQuoted(it.search, it.priceIds, it.quoted);
  const { r, priceIds } = await reviewFlight(it.search, it.priceIds);
  assertNet(r.total);
  const next: FlightItinerary = { ...it, priceIds, quoted: quotedFares(priceIds) ?? it.quoted, option: r.option, fare: { ...r.fare, total: r.total }, addons: r.addons, seatSelection: r.seatSelection, sessionExpiresAt: sessionEnd(r.sessionSeconds) };
  return { r, next, priceIds, extras: await recheckExtras(b, r.supplierRef, it, next) };
}

/**
 * After a new review, keeps the bags and meals the airline still offers (at its new price) and the seats
 * that are still free, and drops the rest. Returns null when nothing was picked. If the seat map can't be
 * read, all seats are dropped so the airline booking can't fail on a seat (the traveller still gets a free
 * seat at check-in).
 */
async function recheckExtras(b: Booking, supplierRef: string, old: FlightItinerary, it: FlightItinerary) {
  // The new review may number the same flights differently.
  const now = (id?: string) => it.option.segments[old.option.segments.findIndex((s) => s.id === id)]?.id ?? id;
  const addons = safeJson<SelectedAddon[]>(b.addons, []).map((a) => (a.segmentId ? { ...a, segmentId: now(a.segmentId) } : a));
  if (!addons.length) return null;
  const extras: SelectedAddon[] = [];
  const gone: string[] = [];
  for (const a of addons.filter((x) => x.type !== "seat")) {
    const o = offerFor(it, a);
    if (o) extras.push(o);
    else gone.push(a.label);
  }
  const picked = addons.filter((a) => a.type === "seat");
  const travellers = safeJson<Traveller[]>(b.travellers, []);
  const maps = picked.length && it.seatSelection ? await seatMapsFor(supplierRef, it.option, { fresh: true }).catch(() => []) : [];
  const kept: SelectedAddon[] = [];
  const dropped: string[] = [];
  for (const p of picked) {
    try {
      kept.push(...checkSeats(travellers, [...kept, p], maps).slice(-1));
    } catch {
      dropped.push(p.code);
    }
  }
  const next = [...extras, ...kept];
  return {
    addons: next,
    travellers: travellers.map((t, i) => ({ ...t, ...extrasByTraveller(next, i) })),
    addonsTotal: next.reduce((a, x) => a + x.amount, 0),
    dropped,
    gone,
  };
}

/** The bag or meal the supplier offers for this pick, at the supplier's price, or null. */
function offerFor(it: FlightItinerary, a: Pick<SelectedAddon, "traveller" | "type" | "code" | "segmentId">): SelectedAddon | null {
  if (a.type === "seat") return null;
  const o = it.addons[a.type === "baggage" ? "baggage" : "meals"].find((x) => x.code === a.code && (!a.segmentId || x.segmentId === a.segmentId));
  if (!o) return null;
  const s = it.option.segments.length > 1 ? it.option.segments.find((x) => x.id === o.segmentId) : undefined;
  return { traveller: a.traveller, type: a.type, code: o.code, label: s ? `${o.label} · ${s.from}–${s.to}` : o.label, amount: o.amount, segmentId: o.segmentId };
}

/** Everything picked for one traveller, the way the supplier booking wants it. */
function extrasByTraveller(addons: SelectedAddon[], i: number): Pick<Traveller, "baggage" | "meal" | "bags" | "meals" | "seats"> {
  const of = (type: SelectedAddon["type"]) => addons.filter((a) => a.traveller === i && a.type === type);
  const perLeg = (type: SelectedAddon["type"]) => {
    const l = of(type).filter((a) => a.segmentId).map((a) => ({ segmentId: a.segmentId!, code: a.code }));
    return l.length ? l : undefined;
  };
  return { baggage: of("baggage")[0]?.code, meal: of("meal")[0]?.code, bags: perLeg("baggage"), meals: perLeg("meal"), seats: seatsByTraveller(addons, i) };
}

export async function createFlightDraft(actor: Actor, search: FlightSearch, pickedIds: string[]) {
  const { r: review, priceIds, shown } = await reviewFlight(search, pickedIds);
  const shownTotal = shown.every((n) => n != null) ? shown.reduce<number>((a, n) => a + (n as number), 0) : undefined;
  const r =
    !review.priceChanged && shownTotal != null && Math.abs(review.total - shownTotal) >= 1
      ? { ...review, priceChanged: true, oldTotal: shownTotal }
      : review;
  const first = r.option.segments[0];
  const it: Itinerary = {
    kind: "FLIGHT",
    search,
    option: r.option,
    fare: { ...r.fare, total: r.total },
    priceIds,
    quoted: quotedFares(priceIds),
    addons: r.addons,
    requires: r.requires,
    seatSelection: r.seatSelection,
    priceChanged: r.priceChanged && r.oldTotal ? { from: r.oldTotal, to: r.total } : undefined,
    sessionExpiresAt: sessionEnd(r.sessionSeconds),
  };
  const pax = search.pax.adults + search.pax.children + search.pax.infants;
  const lastDate = search.returnDate ?? search.legs?.at(-1)?.date;
  return createDraft(actor, {
    product: "FLIGHT",
    supplierRef: r.supplierRef,
    supplierItemId: priceIds.join(","),
    title: tripRoute(searchLegs(search)),
    subtitle: `${fmtDate(search.date)}${lastDate ? " – " + fmtDate(lastDate) : ""} · ${first.airlineName} · ${pax} traveller${pax > 1 ? "s" : ""}`,
    travelDate: parseDay(search.date),
    endDate: lastDate ? parseDay(lastDate) : undefined,
    itinerary: it,
    net: r.total,
    ctx: { airline: first.airline, origin: search.from, destination: search.to, cabin: search.cabin, domestic: searchLegs(search).every((l) => isDomestic(l.from, l.to)) },
  });
}

export async function createHotelDraft(actor: Actor, search: HotelSearch, hotelId: string, optionId: string) {
  // The city picks the pricing rule, so it has to be the one this hotel is listed in.
  if (!(await hotels().inCity(hotelId, search.city))) throw new BookingError("This hotel doesn't match your search. Please search again.", "SEARCH");
  const r = await hotels().review(hotelId, optionId, search);
  const nights = nightsBetween(search.checkIn, search.checkOut);
  const guests = search.rooms.reduce((a, x) => a + x.adults + x.children, 0);
  return createDraft(actor, {
    product: "HOTEL",
    supplierRef: r.supplierRef,
    supplierItemId: `${hotelId}|${optionId}`,
    title: r.hotel.name,
    subtitle: `${r.hotel.city} · ${fmtDate(search.checkIn)} – ${fmtDate(search.checkOut)} · ${nights} night${nights > 1 ? "s" : ""} · ${guests} guest${guests > 1 ? "s" : ""}`,
    travelDate: parseDay(search.checkIn),
    endDate: parseDay(search.checkOut),
    itinerary: {
      kind: "HOTEL",
      search,
      hotel: r.hotel,
      room: r.room,
      cancellation: r.cancellation,
      penalties: r.penalties,
      nights,
      priceChanged: r.priceChanged && r.oldTotal ? { from: r.oldTotal, to: r.total } : undefined,
      panRequired: r.panRequired,
      passportRequired: r.passportRequired,
      holdAllowed: r.holdAllowed,
      holdUntil: r.holdUntil,
    },
    net: r.total,
    ctx: { city: search.city, stars: r.hotel.stars },
  });
}

export async function createCabDraft(actor: Actor, search: CabSearch, optionId: string) {
  const list = await cabs().search(search);
  const cab = list.find((c) => c.id === optionId);
  if (!cab) throw new BookingError("That cab is no longer available. Please search again.");
  // The supplier's own names for the places that were priced, not the words sent by the browser.
  const from = cab.pickup ?? search.from;
  const to = search.to ? (cab.drop ?? search.to) : undefined;
  return createDraft(actor, {
    product: "CAB",
    supplierRef: `CAB${Date.now().toString(36).toUpperCase()}`,
    supplierItemId: optionId,
    title: `${from}${to ? " → " + to : ""}`,
    subtitle: `${cab.model} · ${fmtDate(search.date)}, ${search.time}`,
    travelDate: parseDay(search.date),
    itinerary: { kind: "CAB", search: { ...search, from, to }, cab },
    net: cab.total,
    ctx: { city: cityOfPlace(from) },
  });
}

export async function createInsuranceDraft(actor: Actor, search: InsuranceSearch, planId: string) {
  const plans = await insurance().quote(search);
  const plan = plans.find((p) => p.id === planId);
  if (!plan) throw new BookingError("That plan is no longer available.");
  return createDraft(actor, {
    product: "INSURANCE",
    supplierRef: `INS${Date.now().toString(36).toUpperCase()}`,
    supplierItemId: planId,
    title: `${plan.name} · ${search.destination}`,
    subtitle: `${plan.insurer} · ${fmtDate(search.startDate)} – ${fmtDate(search.endDate)} · ${search.travellers} traveller${search.travellers > 1 ? "s" : ""}`,
    travelDate: parseDay(search.startDate),
    endDate: parseDay(search.endDate),
    itinerary: { kind: "INSURANCE", search, plan },
    net: plan.premium,
    ctx: {},
  });
}

/* ---------------- Totals, details, promo ---------------- */

/** Works the totals out again. A promo discount follows what is in the booking now, unless it is given. */
async function recompute(b: Booking, patch: Partial<Pick<Booking, "addonsTotal" | "insuranceTotal" | "discount" | "promoCode">> = {}) {
  const channel = b.channel as "B2C" | "CORPORATE";
  const { gstRate } = await feeFor(b.product, channel);
  const next = { ...b, ...patch };
  const total = (discount: number) =>
    computeTotal({
      supplierFare: next.supplierFare,
      markup: next.markup,
      addonsTotal: next.addonsTotal,
      insuranceTotal: next.insuranceTotal,
      convenienceFee: next.convenienceFee,
      gstRate,
      discount,
    });
  if (patch.discount === undefined && next.promoCode) {
    const promo = await db.promoCode.findUnique({ where: { code: next.promoCode } });
    // Only what the code is worth on this amount; how often it was used is checked when paying starts.
    const res = evaluatePromo(promo && { ...promo, usageLimit: null }, { product: b.product, channel, amount: total(0).total, userBookings: 0, userUses: -1 });
    next.discount = res.ok ? res.discount : 0;
    if (!res.ok) next.promoCode = null;
  }
  const t = total(next.discount);
  return { addonsTotal: t.addonsTotal, insuranceTotal: t.insuranceTotal, gstOnFee: t.gstOnFee, discount: t.discount, total: t.total, promoCode: next.promoCode };
}

export async function getBooking(id: string) {
  return db.booking.findUnique({ where: { id }, include: { payments: { orderBy: { createdAt: "desc" } }, company: { include: { policy: true } }, user: true, traveller: true } });
}

const EDITABLE = ["DRAFT", "PAYMENT_FAILED", "PENDING_PAYMENT"];
/** No money held. Once a payment is in, the booking may not be changed or paid again. */
const UNPAID = { payments: { none: { status: "SUCCESS" } } } satisfies Prisma.BookingWhereInput;

function assertEditable(b: Booking & { payments: { status: string }[] }) {
  if (!EDITABLE.includes(b.status) || b.payments.some((p) => p.status === "SUCCESS")) throw new BookingError("This booking can no longer be changed.", "LOCKED");
}

/** Everything a payment was agreed for. A payment only counts for a booking that still looks the same. */
export function paymentFingerprint(b: Pick<Booking, "total" | "currency" | "travellers" | "addons" | "insurance" | "promoCode" | "contactName" | "contactEmail" | "contactPhone" | "gstDetails" | "itinerary">) {
  const notes = safeJson<{ notes?: unknown } | null>(b.itinerary, null)?.notes ?? null;
  return createHash("sha256")
    .update(JSON.stringify([b.total, b.currency, b.travellers, b.addons, b.insurance, b.promoCode, b.contactName, b.contactEmail, b.contactPhone, b.gstDetails, notes]))
    .digest("hex");
}

/** Payments started before the booking changed no longer count. If one is paid anyway, it is refunded. */
async function supersedePayments(b: Booking) {
  await db.payment.updateMany({ where: { bookingId: b.id, status: "INITIATED", fingerprint: { not: paymentFingerprint(b) } }, data: { status: "SUPERSEDED" } });
}

/**
 * Saves a shopper's change, but only onto the exact version of the booking it was worked out from and
 * only while nothing has been paid, so a payment landing at the same moment can't be mixed up with it.
 */
async function writeEdit(b: Booking, data: Prisma.BookingUpdateManyMutationInput) {
  // An approval covers the trip as it was approved: another price or other travellers need a new one.
  const changed =
    (typeof data.total === "number" && Math.abs(data.total - b.total) >= 0.01) || (typeof data.travellers === "string" && whoTravels(data.travellers) !== whoTravels(b.travellers));
  const w = await db.booking.updateMany({ where: { id: b.id, status: { in: EDITABLE }, updatedAt: b.updatedAt, ...UNPAID }, data: { ...data, ...(b.approvedAt && changed ? { approvedAt: null, approvedById: null, approvalNote: null } : {}) } });
  if (!w.count) throw new BookingError("This booking has just changed or been paid. Please reload the page to see where it stands.", "LOCKED");
  const next = await db.booking.findUniqueOrThrow({ where: { id: b.id } });
  await supersedePayments(next);
  if (b.promoCode && next.promoCode !== b.promoCode) await releasePromo(b.id);
  return next;
}

const whoTravels = (json: string) =>
  safeJson<Traveller[]>(json, [])
    .map((t) => `${t.type}|${t.firstName}|${t.lastName}`.toLowerCase())
    .join(",");

const PAX_AGES = { ADULT: [12, 130], CHILD: [2, 11], INFANT: [0, 1] } as const;
const AGE_TEXT = { ADULT: "12 or older", CHILD: "2 to 11 years old", INFANT: "under 2" } as const;
const isPastDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && toDay(parseDay(s)) === s && s >= "1900-01-01" && s <= toDay(new Date());

export function validateDetails(it: Itinerary, input: CheckoutInput): string[] {
  const errs: string[] = [];
  if (!input.contact.name.trim()) errs.push("Contact name is required.");
  if (!isEmailAddress(input.contact.email.trim())) errs.push("Enter a valid email address.");
  if (input.contact.phone.replace(/\D/g, "").length < 10) errs.push("Enter a valid 10-digit mobile number.");
  const expected =
    it.kind === "FLIGHT" ? it.search.pax.adults + it.search.pax.children + it.search.pax.infants : it.kind === "HOTEL" ? it.search.rooms.reduce((a, r) => a + r.adults + r.children, 0) : it.kind === "INSURANCE" ? it.search.travellers : 1;
  if (input.travellers.length < expected) errs.push(`Please add details for all ${expected} traveller${expected > 1 ? "s" : ""}.`);
  // Everyone travelling was priced, and everyone priced is travelling.
  if (input.travellers.length > expected) errs.push(`This booking is priced for ${expected} traveller${expected > 1 ? "s" : ""}. Please search again to add more.`);
  if (it.kind === "FLIGHT" && input.travellers.length === expected) {
    const n = (type: Traveller["type"]) => input.travellers.filter((t) => t.type === type).length;
    const { adults, children, infants } = it.search.pax;
    if (n("ADULT") !== adults || n("CHILD") !== children || n("INFANT") !== infants) errs.push("The travellers don't match the adults, children and infants this fare was priced for. Please search again.");
  }
  if (it.kind === "HOTEL" && input.travellers.length === expected) errs.push(...hotelGuestErrors(it, input.travellers));
  input.travellers.forEach((t, i) => {
    if (t.dob && !isPastDay(t.dob)) errs.push(`Traveller ${i + 1}: enter a valid date of birth.`);
    else if (t.dob && it.kind === "FLIGHT" && PAX_AGES[t.type]) {
      const age = ageOn(t.dob, it.search.date);
      if (age < PAX_AGES[t.type][0] || age > PAX_AGES[t.type][1]) errs.push(`Traveller ${i + 1}: must be ${AGE_TEXT[t.type]} on the travel date for this fare.`);
    }
    if (!t.firstName.trim() || !t.lastName.trim()) errs.push(`Traveller ${i + 1}: first and last name are required.`);
    if (it.kind === "FLIGHT" && it.requires.passport && !t.passportNo && t.type !== "INFANT") errs.push(`Traveller ${i + 1}: passport number is required for this route.`);
    if (it.kind === "FLIGHT" && (t.type !== "ADULT" || it.requires.dob) && !t.dob) errs.push(`Traveller ${i + 1}: date of birth is required.`);
    if (it.kind === "INSURANCE" && !t.dob) errs.push(`Traveller ${i + 1}: date of birth is required for the policy.`);
    if (it.kind === "INSURANCE" && !t.passportNo) errs.push(`Traveller ${i + 1}: passport number is required for the policy.`);
  });
  if (it.kind === "FLIGHT" && input.cover?.planId) {
    const abroad = coverSearchFor(it, defaultAges(it))?.tripType === "INTERNATIONAL";
    input.travellers.forEach((t, i) => {
      if (!t.dob) errs.push(`Traveller ${i + 1}: date of birth is needed for the travel insurance.`);
      if (abroad && t.type !== "INFANT" && !t.passportNo) errs.push(`Traveller ${i + 1}: passport number is needed for the travel insurance.`);
    });
  }
  if (input.cab?.flightNo && !/^[A-Za-z0-9]{2}\s?-?\d{1,5}[A-Za-z]?$/.test(input.cab.flightNo.trim())) errs.push("Enter a valid flight number, e.g. 6E 2134.");
  if (input.cab?.request && input.cab.request.length > 200) errs.push("Keep the special request under 200 characters.");
  if (input.gst?.number && !validGstin(input.gst.number)) errs.push(GSTIN_ERROR);
  if (input.gst?.number && input.gst.email && !isEmailAddress(input.gst.email.trim())) errs.push("Enter a valid email address for the GST details.");
  return errs;
}

const PAN = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

/** The guests are listed room by room, adults first, because that is how the room is booked. */
function hotelGuestErrors(it: Extract<Itinerary, { kind: "HOTEL" }>, travellers: CheckoutInput["travellers"]) {
  const errs: string[] = [];
  const slots = it.search.rooms.flatMap((r, room) => [...Array.from({ length: r.adults }, (_, a) => ({ type: "ADULT", room, lead: a === 0 })), ...Array.from({ length: r.children }, () => ({ type: "CHILD", room, lead: false }))]);
  if (travellers.some((t, i) => t.type !== slots[i].type)) return ["The guests don't match the rooms you searched for. Please search again."];
  const leads = travellers.filter((_, i) => slots[i].lead).map((t) => t.firstName.trim().toLowerCase());
  if (new Set(leads).size !== leads.length) errs.push("Give each room's lead guest a different first name: the hotel tells the rooms apart by it.");
  travellers.forEach((t, i) => {
    if (it.panRequired && t.type === "ADULT" && !PAN.test(t.pan ?? "")) errs.push(`Guest ${i + 1}: this hotel needs each adult's PAN, such as ABCDE1234F.`);
    if (it.passportRequired && (!t.passportNo || !t.passportExpiry || !t.dob)) errs.push(`Guest ${i + 1}: this hotel needs the passport number, its expiry date and the date of birth.`);
    else if (it.passportRequired && t.passportExpiry! <= it.search.checkOut) errs.push(`Guest ${i + 1}: the passport must be valid beyond the stay.`);
  });
  return errs;
}

export async function saveDetails(bookingId: string, input: CheckoutInput) {
  const b = await db.booking.findUnique({ where: { id: bookingId }, include: { payments: true } });
  if (!b) throw new BookingError("Booking not found", "NOT_FOUND");
  assertEditable(b);
  let it = safeJson<Itinerary>(b.itinerary, null as unknown as Itinerary);
  const errs = validateDetails(it, input);
  if (errs.length) throw new BookingError(errs.join(" "), "VALIDATION");
  // Only accept add-ons the supplier actually offered, at the supplier's price.
  let addons: SelectedAddon[] = [];
  if (it.kind === "FLIGHT" && input.addons?.length) {
    const trip = it;
    addons = input.addons
      .map((a) => (input.travellers[a.traveller] ? offerFor(trip, a) : null))
      // One of each kind per traveller and flight, because that is all that gets booked.
      .filter((x, i, all): x is SelectedAddon => !!x && all.findIndex((y) => y?.traveller === x.traveller && y.type === x.type && y.segmentId === x.segmentId) === i);
    // Seats: checked against the airline's seat map, at the airline's price.
    const seatPicks = input.addons.filter((a) => a.type === "seat");
    if (seatPicks.length) {
      if (!it.seatSelection) throw new BookingError("Seat selection isn't available on this fare. You'll get a seat at check-in.", "SEAT");
      try {
        const maps = await seatMapsFor(b.supplierRef ?? "", it.option);
        addons.push(...checkSeats(input.travellers, seatPicks, maps));
      } catch (e) {
        if (e instanceof SeatError) throw new BookingError(e.message, "SEAT");
        throw new BookingError("We couldn't check the seats with the airline just now. Please try again, or continue without seats.", "SEAT");
      }
    }
  }
  const travellers: Traveller[] = input.travellers.map((t, i) => ({
    ...t,
    // Only kept when the hotel asks for it.
    pan: it.kind === "HOTEL" && it.panRequired && t.type === "ADULT" ? t.pan : undefined,
    firstName: t.firstName.trim(),
    lastName: t.lastName.trim(),
    ...extrasByTraveller(addons, i),
  }));
  if (it.kind === "HOTEL" && it.held && whoTravels(JSON.stringify(travellers)) !== whoTravels(b.travellers)) {
    throw new BookingError("The hotel is holding this room in these guests' names, so they can't be changed. Call us if a name is wrong.", "LOCKED");
  }
  const addonsTotal = addons.reduce((a, x) => a + x.amount, 0);
  // Travel insurance with the flight: priced again for the real travellers' ages.
  let cover: FlightCover | null = null;
  if (it.kind === "FLIGHT" && input.cover?.planId) {
    try {
      cover = await priceCover(it, travellers, input.cover.planId, b.channel as "B2C" | "CORPORATE", b.companyId);
    } catch (e) {
      throw new BookingError(e instanceof SupplierError ? e.forShopper : "We couldn't add the travel insurance right now. Please try again or continue without it.", "COVER");
    }
  }
  // A policy on its own is priced again for the travellers' real ages, from their dates of birth.
  let repriced: { itinerary: string; supplierFare: number; markup: number } | null = null;
  if (it.kind === "INSURANCE") {
    const { search, plan } = it;
    const ages = travellers.map((t) => ageOn(t.dob!, search.startDate));
    if (ages.join() !== search.ages.join()) {
      const nextSearch = { ...search, ages, travellers: ages.length };
      const plans = await insurance().quote(nextSearch).catch((e) => {
        if (!(e instanceof SupplierError) || !["NOT_COVERED", "INS_8353"].includes(e.code)) throw e;
        const who = ages.length > 1 ? `travellers aged ${ages.join(", ")}` : `a traveller aged ${ages[0]}`;
        throw new BookingError(`No plan is available online for ${who} on this trip. Nothing was charged. Please call us and we'll look for other cover.`, "PLAN_GONE");
      });
      const next = plans.find((p) => p.id === plan.id);
      if (!next) throw new BookingError("This plan isn't available for these travellers' ages. Please search again.", "PLAN_GONE");
      const p = await priceDraft("INSURANCE", next.premium, { product: "INSURANCE", channel: b.channel as "B2C" | "CORPORATE", companyId: b.companyId });
      it = { ...it, search: nextSearch, plan: next };
      repriced = { itinerary: JSON.stringify(it), supplierFare: p.supplierFare, markup: p.markup };
    }
  }
  const totals = await recompute({ ...b, ...(repriced ?? {}) }, { addonsTotal, insuranceTotal: cover?.sell ?? 0 });
  const notes = it.kind === "CAB" ? { flightNo: input.cab?.flightNo?.trim().toUpperCase() || undefined, request: input.cab?.request?.trim() || undefined } : undefined;
  const saved = await writeEdit(b, {
    ...(repriced ?? {}),
    ...(notes ? { itinerary: JSON.stringify({ ...it, notes }) } : {}),
    travellers: JSON.stringify(travellers),
    addons: JSON.stringify(addons),
    contactName: input.contact.name.trim(),
    contactEmail: input.contact.email.trim().toLowerCase(),
    contactPhone: input.contact.phone.trim(),
    contactKey: mailboxKey(input.contact.email),
    gstDetails: input.gst?.number ? JSON.stringify({ gst: { ...input.gst, number: input.gst.number.trim().toUpperCase() } }) : null,
    insurance: cover ? JSON.stringify(cover) : null,
    ...totals,
  });
  if (repriced && saved.total - b.total >= 1) {
    throw new BookingError(`For your travellers' dates of birth, this policy costs ${money(saved.total)} instead of ${money(b.total)}. Please check the new total and continue.`, "FARE_CHANGED");
  }
  if (b.discount - saved.discount >= 1) {
    throw new BookingError(
      saved.promoCode ? `${saved.promoCode} now takes ${money(saved.discount)} off instead of ${money(b.discount)}. Please check the new total and continue.` : `${b.promoCode} doesn't apply to this booking any more. Please check the new total and continue.`,
      "FARE_CHANGED",
    );
  }
  const shown = input.cover?.shownPrice;
  if (cover && shown != null && Math.abs(cover.sell - shown) >= 1) {
    throw new BookingError(
      `For your travellers' ages, ${cover.plan.name} costs ${money(cover.sell)} instead of ${money(shown)}. Please check the new total and continue.`,
      "FARE_CHANGED",
    );
  }
  return saved;
}

export async function applyPromo(bookingId: string, rawCode: string, userId?: string | null) {
  const b = await db.booking.findUnique({ where: { id: bookingId }, include: { payments: true } });
  if (!b) throw new BookingError("Booking not found", "NOT_FOUND");
  assertEditable(b);
  const code = rawCode.trim().toUpperCase();
  const promo = await db.promoCode.findUnique({ where: { code } });
  const who = sameShopper({ ...b, userId: userId ?? b.userId });
  const mine: Prisma.BookingWhereInput = { id: { not: b.id }, AND: [PAID, { OR: who }] };
  const userBookings = who.length ? await db.booking.count({ where: mine }) : 0;
  const userUses = who.length ? await db.booking.count({ where: { ...mine, promoCode: code } }) : 0;
  const preDiscount = b.total + b.discount;
  const res = evaluatePromo(promo, { product: b.product, channel: b.channel as "B2C" | "CORPORATE", amount: preDiscount, userBookings, userUses });
  if (!res.ok) throw new BookingError(res.reason, "PROMO_INVALID");
  const totals = await recompute(b, { discount: res.discount, promoCode: code });
  return writeEdit(b, totals);
}

/** The code can't be used for this payment after all: take it off and show the shopper the new total. */
async function promoRefused(b: Booking, reason: string): Promise<never> {
  await writeEdit(b, await recompute(b, { discount: 0, promoCode: null }));
  throw new BookingError(`${b.promoCode} was removed: ${reason} Please check the new total and continue.`, "FARE_CHANGED");
}
class PromoRefused extends Error {}

export async function removePromo(bookingId: string) {
  const b = await db.booking.findUnique({ where: { id: bookingId }, include: { payments: true } });
  if (!b) throw new BookingError("Booking not found", "NOT_FOUND");
  assertEditable(b);
  const totals = await recompute(b, { discount: 0, promoCode: null });
  return writeEdit(b, totals);
}

/** Promo codes the shopper can see at checkout. */
export async function visiblePromos(product: string, channel: "B2C" | "CORPORATE") {
  const now = new Date();
  const list = await db.promoCode.findMany({
    where: { active: true, showOnSite: true, validFrom: { lte: now }, OR: [{ validTo: null }, { validTo: { gte: now } }] },
    orderBy: { value: "desc" },
  });
  return list.filter((p) => p.products.split(",").includes(product) && (p.channel === "ALL" || p.channel === channel)).slice(0, 4);
}

/* ---------------- Checkout & payment ---------------- */

export type CheckoutOutcome =
  | { kind: "redirect"; url: string }
  | { kind: "approval"; bookingId: string; violations: string[] }
  | { kind: "confirmed"; bookingId: string }
  | { kind: "failed"; bookingId: string; reason: string };

export async function startCheckout(bookingId: string, appUrl: string, opts: { payByCard?: boolean; submittedBy?: string | null } = {}): Promise<CheckoutOutcome> {
  let b = await getBooking(bookingId);
  if (!b) throw new BookingError("Booking not found", "NOT_FOUND");
  // Paid and still being confirmed counts as done: never take a second payment for it.
  if (b.status === "CONFIRMED" || (b.status === "PENDING_PAYMENT" && b.payments.some((p) => p.status === "SUCCESS"))) return { kind: "confirmed", bookingId };
  if (!EDITABLE.includes(b.status)) throw new BookingError("This booking can't be paid right now.", "LOCKED");
  if (!b.contactEmail || b.travellers === "[]") throw new BookingError("Please add traveller details first.", "VALIDATION");
  const it = safeJson<Itinerary>(b.itinerary, null as unknown as Itinerary);
  await assertSoldOnline(b);
  assertSameSupplier(b);
  if (b.companyId) assertActiveCompany(b.company);
  await renewOffer(b, it);
  b = (await getBooking(bookingId))!; // the hold may have been renewed on it

  if (b.channel === "CORPORATE" && b.company) {
    const violations = policyViolations(b.company.policy, it, policyFare(b), b.travelDate, { insured: !!b.insurance });
    if (!b.approvedAt) await db.booking.update({ where: { id: b.id }, data: { policyViolations: JSON.stringify(violations) } });
    if (!b.approvedAt && needsApproval(b.company.policy, violations)) {
      const sent = await db.booking.updateMany({ where: { id: b.id, status: { in: EDITABLE }, ...UNPAID }, data: { status: "PENDING_APPROVAL", submittedById: opts.submittedBy ?? null } });
      if (!sent.count) throw new BookingError("This booking can't be paid right now.", "LOCKED");
      return { kind: "approval", bookingId: b.id, violations };
    }
    if (!opts.payByCard && b.company.billingMode !== "CARD") return chargeCompany(b.id);
  }

  // Real trips are only ever sold for real money, and the other way round.
  const provider = paymentMode();
  const problem = modeProblem(provider);
  if (problem) {
    await alertDesk("payments-off", "Customers can't pay", [problem, "Checkout is closed until this is fixed in admin Settings or on the server."], { everyMinutes: 60 });
    throw new BookingError("Online payment isn't available right now, so nothing was charged. Please try again a little later or call us.", "PAYMENT_INIT");
  }

  await assertRealTrip(b, provider);

  if (b.promoCode) {
    const held = await db.$transaction((tx) => takePromo(tx, b!, { paid: false }));
    if (!held.ok) return promoRefused(b, held.reason);
    if (b.discount - held.discount >= 1) {
      await writeEdit(b, await recompute(b));
      throw new BookingError(`${b.promoCode} now takes ${money(held.discount)} off. Please check the new total and continue.`, "FARE_CHANGED");
    }
  }

  const txn = newTxnId();
  const pay = await db.payment.create({ data: { bookingId: b.id, provider, test: testPayment(provider), merchantTxnId: txn, amount: b.total, fingerprint: paymentFingerprint(b) } });
  const segs = it.kind === "FLIGHT" ? it.option.segments : [];
  const riskData =
    it.kind === "FLIGHT"
      ? {
          flightData: [
            {
              journeyType: it.search.returnDate ? "RETURN" : "ONEWAY",
              reservationDate: new Date().toISOString().slice(0, 10).replace(/-/g, ""),
              legData: segs.map((s, i) => ({
                routeId: "1",
                legId: String(i + 1),
                flightNumber: s.flightNo.replace(/\s/g, ""),
                departureAirportCode: s.from,
                departureDate: s.depart + ":00",
                arrivalAirportCode: s.to,
                arrivalDate: s.arrive + ":00",
                carrierCode: s.airline,
                airlineServiceClass: it.fare.cabin,
              })),
              passengerData: safeJson<Traveller[]>(b.travellers, []).map((t) => ({ firstName: t.firstName, lastName: t.lastName })),
            },
          ],
        }
      : it.kind === "HOTEL"
        ? { lodgingData: [{ checkInDate: it.search.checkIn.replace(/-/g, ""), checkOutDate: it.search.checkOut.replace(/-/g, ""), city: it.hotel.city, country: "IND", lodgingName: it.hotel.name, rating: String(it.hotel.stars) }] }
        : undefined;
  try {
    const init = await gateway().initiate({
      merchantTxnId: txn,
      amount: b.total,
      customer: { name: b.contactName ?? "Guest", email: b.contactEmail ?? "", phone: b.contactPhone ?? "" },
      callbackUrl: `${appUrl}/api/payments/callback`,
      riskData,
      description: `${b.title} (${b.ref})`,
    });
    await db.payment.update({ where: { id: pay.id }, data: { gid: init.gid, redirectUrl: init.redirectUrl, statusUrl: init.statusUrl, raw: init.raw ? JSON.stringify(init.raw) : undefined } });
    await db.booking.updateMany({ where: { id: b.id, status: { in: EDITABLE } }, data: { status: "PENDING_PAYMENT" } });
    return { kind: "redirect", url: init.redirectUrl };
  } catch (e) {
    await db.payment.update({ where: { id: pay.id }, data: { status: "FAILED", raw: String((e as Error).message) } });
    await releasePromo(b.id);
    console.error(`[payment] ${b.ref}: couldn't start the payment:`, (e as Error).message);
    throw new BookingError("We couldn't start the payment. Nothing was charged. Please try again in a moment.", "PAYMENT_INIT");
  }
}

/** Before money is taken: the trip hasn't started, and the supplier still sells it at this price. */
async function renewOffer(b: Booking, it: Itinerary) {
  if (!sold(b.product, it.search)) throw new BookingError("We don't offer this kind of trip online at the moment, so nothing was charged.", "SEARCH");
  const late = tooLate(b);
  if (late) throw new BookingError(late, "SEARCH");
  await renewInsurance(b, it);
  if (it.kind === "FLIGHT") await renewFlightHold(b, it);
  // A hold that was released or has run out took its reservation with it, so there is nothing left to pay for.
  if (it.kind === "HOTEL" && it.held && (it.held.released || Date.parse(it.held.until) < Date.now() + 5 * 60_000)) {
    throw new BookingError("The hold on this room has ended, so nothing was charged. Please search again.", "SEARCH");
  }
}

/** TripJack's servers are set per product. One still on a test server isn't sold for real money. */
async function assertRealTrip(b: Pick<Booking, "product">, provider: string) {
  if (!paidButNotReal({ provider }, b.product)) return;
  const what = { FLIGHT: "Flights", HOTEL: "Hotels", CAB: "Cabs", INSURANCE: "Insurance" }[b.product] ?? "These trips";
  await alertDesk(`test-supplier:${b.product}`, `${what} can't be booked`, [`Payments are real, but the TripJack servers for this product are test ones, so nobody can pay for it.`, "Enter its live server addresses in admin Settings > API keys."], { everyMinutes: 60 });
  throw new BookingError(`${what} can't be booked online right now, so nothing was charged. Please call us and we'll help.`, "PAYMENT_INIT");
}

/** Staff can switch a product to requests only, and one that can't be booked by itself after payment is never paid for. */
async function assertSoldOnline(b: Pick<Booking, "product">) {
  const why = await offlineReason(b.product);
  // Test servers under real payments have their own check and alert (assertRealTrip).
  if (why !== "SWITCHED_OFF" && why !== "NO_WALLET_USER") return;
  if (why === "NO_WALLET_USER") {
    const what = b.product === "CAB" ? "Cabs" : "Insurance";
    await alertDesk(`no-wallet-user:${b.product}`, `${what} can't be paid for online`, ["The TripJack wallet user id isn't set, so a booking would fail after the customer has paid. Customers send a request instead.", "Enter it in admin Settings > Payments & TripJack."], { everyMinutes: 12 * 60 });
  }
  throw new BookingError("Our travel desk books this for you, so there is nothing to pay online. Please reload the page and send us your request.", "REQUEST_ONLY");
}

/** A price from another supplier (the sandbox, or TripJack before a switch) can't be booked with the current one. */
function assertSameSupplier(b: Booking) {
  if (supplierOf(b) !== supplierMode()) throw new BookingError("This price is no longer available. Please search again to book this trip.", "SEARCH");
}

/** Insurance is sold at today's premium and never for a trip that has already started. */
async function renewInsurance(b: Booking, it: Itinerary) {
  if (it.kind === "INSURANCE") {
    if (it.search.startDate < toDay(new Date())) throw new BookingError("This policy's start date has passed. Please get a new quote.", "SEARCH");
    const now = (await quoteCover(it.search)).find((p) => p.id === it.plan.id);
    if (!now) throw new BookingError("This plan isn't available any more. Please get a new quote.", "PLAN_GONE");
    if (Math.abs(now.premium - it.plan.premium) < 1) return;
    const p = await priceDraft("INSURANCE", now.premium, { product: "INSURANCE", channel: b.channel as "B2C" | "CORPORATE", companyId: b.companyId });
    const next = { supplierFare: p.supplierFare, markup: p.markup };
    const saved = await writeEdit(b, { itinerary: JSON.stringify({ ...it, plan: now }), ...next, ...(await recompute({ ...b, ...next })) });
    throw new BookingError(`The price of this policy has changed. It now costs ${money(saved.total)} instead of ${money(b.total)}. Please check the new total and pay again.`, "FARE_CHANGED");
  }
  const cover = it.kind === "FLIGHT" ? safeJson<FlightCover | null>(b.insurance, null) : null;
  if (it.kind !== "FLIGHT" || !cover) return;
  let now: FlightCover;
  try {
    now = await priceCover(it, safeJson<Traveller[]>(b.travellers, []), cover.plan.id, b.channel as "B2C" | "CORPORATE", b.companyId);
  } catch (e) {
    throw new BookingError(e instanceof SupplierError ? e.forShopper : "We couldn't check the travel insurance just now. Please try again or continue without it.", "COVER");
  }
  if (Math.abs(now.net - cover.net) < 1 && Math.abs(now.sell - cover.sell) < 1) return;
  const saved = await writeEdit(b, { insurance: JSON.stringify(now), ...(await recompute(b, { insuranceTotal: now.sell })) });
  throw new BookingError(`The travel insurance price has changed. Your total is now ${money(saved.total)} instead of ${money(b.total)}. Please check it and pay again.`, "FARE_CHANGED");
}

/** Company money is only for companies MaxTravel has switched on. */
function assertActiveCompany(c: { status: string } | null) {
  if (c?.status !== "ACTIVE") throw new BookingError("Your company's MaxTravel Business account isn't active, so this trip can't be booked. Please contact cs@maxtravel.in.", "COMPANY_INACTIVE");
}

/** The fare a company policy is checked against: what the employee sees, without the booking fee. */
export const policyFare = (b: Booking) => {
  const p = customerPrice(b);
  return p.fare + p.addonsTotal;
};

/** The company's rules ask for an approval this trip doesn't have. */
const approvalMissing = (b: Booking, c: { policy: TravelPolicy | null }) =>
  !b.approvedAt && needsApproval(c.policy, policyViolations(c.policy, safeJson<Itinerary>(b.itinerary, null as unknown as Itinerary), policyFare(b), b.travelDate, { insured: !!b.insurance }));

class NoFunds extends Error {
  constructor(public short: string, public reason: string) {
    super(short);
  }
}

/**
 * Corporate wallet / credit-line billing. The booking is claimed and the money taken in one
 * transaction, and the balance check is part of the update itself, so two trips booked at the same
 * moment can't both spend the same money and one trip can't be charged twice.
 */
export async function chargeCompany(bookingId: string): Promise<CheckoutOutcome> {
  const b = await db.booking.findUnique({ where: { id: bookingId }, include: { company: { include: { policy: true } } } });
  if (!b?.company) throw new BookingError("Company not found", "NOT_FOUND");
  assertActiveCompany(b.company);
  const c = b.company;
  await assertSoldOnline(b);
  assertSameSupplier(b);
  await assertRealTrip(b, c.billingMode === "WALLET" ? "WALLET" : "CREDIT");
  // Checked again on the version being charged, in case the trip was changed since it was approved.
  if (approvalMissing(b, c)) {
    throw new BookingError("This trip has changed and needs approval again. Please submit it once more.", "LOCKED");
  }
  const txn = newTxnId();
  try {
    await db.$transaction(async (tx) => {
      const claimed = await tx.booking.updateMany({ where: { id: b.id, status: { in: EDITABLE }, updatedAt: b.updatedAt, ...UNPAID }, data: { status: "PENDING_PAYMENT", failureReason: null } });
      if (!claimed.count) throw new BookingError("This booking is already being processed.", "LOCKED");
      const code = await takePromo(tx, b, { paid: true });
      if (!code.ok) throw new PromoRefused(code.reason);
      if (b.discount - code.discount >= 1) throw new PromoRefused("What it takes off has changed. You can apply it again.");
      if (c.billingMode === "WALLET") {
        const paid = await tx.company.updateMany({ where: { id: c.id, status: "ACTIVE", walletBalance: { gte: b.total } }, data: { walletBalance: { decrement: b.total } } });
        if (!paid.count) throw new NoFunds("Insufficient wallet balance", "Your company wallet doesn't have enough balance. Ask your travel admin to top it up.");
        const after = await tx.company.findUniqueOrThrow({ where: { id: c.id }, select: { walletBalance: true } });
        await tx.walletTxn.create({ data: { companyId: c.id, type: "DEBIT", amount: b.total, balanceAfter: after.walletBalance, bookingId: b.id, note: `${b.ref} · ${b.title}` } });
        await tx.payment.create({ data: { bookingId: b.id, provider: "WALLET", merchantTxnId: txn, amount: b.total, status: "SUCCESS" } });
      } else {
        // Add first, then look: the row stays locked until the end, and going over the limit undoes it all.
        const after = await tx.company.update({ where: { id: c.id }, data: { creditUsed: { increment: b.total } } });
        if (after.status !== "ACTIVE" || after.creditUsed > after.creditLimit) throw new NoFunds("Credit limit exceeded", "This booking would exceed your company's credit limit.");
        await tx.payment.create({ data: { bookingId: b.id, provider: "CREDIT", merchantTxnId: txn, amount: b.total, status: "SUCCESS" } });
      }
    });
  } catch (e) {
    if (e instanceof PromoRefused) return promoRefused(b, e.message);
    if (!(e instanceof NoFunds)) throw e;
    await db.booking.updateMany({ where: { id: b.id, status: { in: EDITABLE }, ...UNPAID }, data: { status: "PAYMENT_FAILED", failureReason: e.short } });
    return { kind: "failed", bookingId: b.id, reason: e.reason };
  }
  return fulfill(b.id);
}

/** A payment without real money behind it, while the supplier makes real bookings. */
const noRealMoney = (p: Pick<Payment, "provider" | "test">) => (p.test ?? testPayment(p.provider)) && supplierIsLive();

type Settled = { bookingId: string; status: CallbackResult["status"] | "CAPTURED_MISMATCH" };

/** Why money that did arrive can't be used for this booking, or null when everything fits. */
function mismatch(pay: Payment, b: Booking & { payments: Payment[]; company: (Company & { policy: TravelPolicy | null }) | null }, r: CallbackResult): string | null {
  if (noRealMoney(pay)) return "It was a test payment, and this trip would be booked for real";
  if (paidButNotReal(pay, b.product)) return "It was a real payment, and this trip would only be a test booking";
  if (supplierOf(b) !== supplierMode()) return "The booking system was changed after this trip was priced";
  // The company may have been suspended, or its rules tightened, while the payment page was open.
  if (b.companyId && b.company?.status !== "ACTIVE") return "The company's account is no longer active";
  if (b.company && approvalMissing(b, b.company)) return "The trip now needs an approval from the company";
  if (r.currency && r.currency !== pay.currency) return `It was paid in ${r.currency} instead of ${pay.currency}`;
  if (r.amount != null && Math.abs(r.amount - pay.amount) > 0.01) return `${money(r.amount)} arrived instead of ${money(pay.amount)}`;
  if (b.payments.some((p) => p.id !== pay.id && p.status === "SUCCESS")) return "The booking was already paid";
  if (!EDITABLE.includes(b.status)) return `The booking was no longer waiting for payment (${b.status})`;
  if (Math.abs(pay.amount - b.total) > 0.01) return `The total changed from ${money(pay.amount)} to ${money(b.total)} after the payment was started`;
  if (pay.fingerprint && pay.fingerprint !== paymentFingerprint(b)) return "The traveller or trip details changed after the payment was started";
  return null;
}

/**
 * Handles a gateway callback/webhook. Idempotent: safe to call more than once, also at the same time
 * (the browser's return and the webhook often arrive together; only one of them books the trip).
 * Money that arrives but doesn't fit the booking never books anything: it is recorded, refunded and
 * the desk is told.
 */
export async function handlePaymentResult(r: CallbackResult): Promise<Settled> {
  const pay = await db.payment.findUnique({ where: { merchantTxnId: r.merchantTxnId } });
  if (!pay) throw new BookingError("Unknown payment", "NOT_FOUND");
  if (r.provider !== pay.provider) throw new BookingError(`A ${r.provider} result can't settle a ${pay.provider} payment`, "PROVIDER");
  const done = (status: string): Settled => ({ bookingId: pay.bookingId, status: status as Settled["status"] });
  if (CLOSED.includes(pay.status)) return done(pay.status);
  let status = r.status;
  // Never trust the browser redirect alone for real money: confirm with the gateway's own API.
  // (The Razorpay and PhonePe adapters already read the order from the gateway before returning SUCCESS.)
  if (pay.provider === "PAYGLOCAL" && status === "SUCCESS") {
    const s = await (gatewayFor(pay.provider) ?? gateway()).status({ gid: r.gid ?? pay.gid, merchantTxnId: pay.merchantTxnId, statusUrl: pay.statusUrl });
    status = s.status;
  }
  const seen = { gid: r.gid ?? pay.gid, method: r.method, raw: JSON.stringify(r.raw ?? {}) };
  if (status === "PENDING") return done(status);

  if (status !== "SUCCESS") {
    // Nothing is held: it failed, or the gateway already sent it back. Only an open payment can fail,
    // so a late "failed" notice can't undo one that went through, or a booking that is already made.
    const w = await db.payment.updateMany({
      where: { id: pay.id, status: "INITIATED" },
      data: { ...seen, status, ...(status === "REFUNDED" ? { refunded: r.amount ?? pay.amount } : {}) },
    });
    if (w.count) await db.booking.updateMany({ where: { id: pay.bookingId, status: { in: EDITABLE }, ...UNPAID }, data: { status: "PAYMENT_FAILED", failureReason: "Payment was not completed" } });
    if (w.count && !(await db.payment.count({ where: { bookingId: pay.bookingId, status: { in: ["INITIATED", "SUCCESS"] } } }))) await releasePromo(pay.bookingId);
    const now = await db.payment.findUniqueOrThrow({ where: { id: pay.id } });
    return done(CLOSED.includes(now.status) ? now.status : status);
  }

  // Money was captured. A payment that had failed or been replaced can still be paid late.
  const claim = await db.$transaction(async (tx) => {
    const got = await tx.payment.updateMany({ where: { id: pay.id, status: { in: ["INITIATED", "FAILED", "SUPERSEDED"] } }, data: { ...seen, status: "SUCCESS" } });
    if (!got.count) return { won: false as const, reason: null };
    const b = await tx.booking.findUniqueOrThrow({ where: { id: pay.bookingId }, include: { payments: true, company: { include: { policy: true } } } });
    let reason = mismatch(pay, b, r);
    if (!reason) {
      const held = await tx.booking.updateMany({ where: { id: b.id, status: { in: EDITABLE }, updatedAt: b.updatedAt }, data: { status: "PENDING_PAYMENT", failureReason: null } });
      if (!held.count) reason = "The booking changed at the moment the payment came in";
      else {
        // The code's hold may have lapsed while the shopper was paying: it has to be free still.
        const code = await takePromo(tx, b, { paid: true });
        if (!code.ok) reason = `The promo code ${b.promoCode} could no longer be used (${code.reason.replace(/\.$/, "")})`;
      }
    }
    if (reason) await tx.payment.update({ where: { id: pay.id }, data: { status: "CAPTURED_MISMATCH", captured: r.amount ?? pay.amount, note: reason } });
    return { won: true as const, reason };
  });
  if (!claim.won) return done((await db.payment.findUniqueOrThrow({ where: { id: pay.id } })).status);
  if (!claim.reason) {
    await fulfill(pay.bookingId);
    return done("SUCCESS");
  }
  await db.booking.updateMany({
    where: { id: pay.bookingId, status: { in: EDITABLE }, ...UNPAID },
    data: { status: "PAYMENT_FAILED", failureReason: "Your payment didn't match the booking's current details, so it wasn't booked and the money is being returned" },
  });
  await refundMismatch(pay.id);
  return done("CAPTURED_MISMATCH");
}

/** Payment states that a further notice from the gateway never changes. */
const CLOSED = ["SUCCESS", "REFUNDED", "CAPTURED_MISMATCH"];

/** Moves a paid booking on from "being booked". False when someone else has settled or closed it meanwhile. */
async function settleBooking(id: string, data: Prisma.BookingUpdateManyMutationInput) {
  return (await db.booking.updateMany({ where: { id, status: "PENDING_PAYMENT" }, data })).count === 1;
}

/** True when the money held for a booking covers its total. Nothing is bought from a supplier without it. */
export const fullyPaid = (b: Pick<Booking, "total"> & { payments: { status: string; amount: number; refunded: number }[] }) => heldAmount(b.payments) >= b.total - 0.01;

const PENDING_TEXT: Record<string, string> = {
  FLIGHT: "Ticketing in progress with the airline",
  HOTEL: "Your stay is being confirmed with the hotel",
  CAB: "Your cab is being confirmed with the operator",
  INSURANCE: "Your policy is being issued",
};

/** What the supplier is sent to book a saved trip. */
function bookRequest(b: Booking, it: Itinerary) {
  const gst = safeJson<{ gst?: CheckoutInput["gst"] }>(b.gstDetails, {}).gst ?? undefined;
  return {
    supplierRef: b.supplierRef ?? "",
    amount: b.supplierFare + b.addonsTotal,
    travellers: safeJson<Traveller[]>(b.travellers, []),
    contact: { email: b.contactEmail ?? "", phone: b.contactPhone ?? "", name: b.contactName ?? "" },
    gst,
    extra:
      it.kind === "FLIGHT"
        ? { firstSegmentId: it.option.segments[0]?.id, emergencyContact: it.requires.emergencyContact }
        : it.kind === "HOTEL"
          ? { rooms: it.search.rooms.length, occupancy: it.search.rooms, held: !!it.held && !it.held.released }
          : it.kind === "CAB"
            ? { cab: it.cab, search: it.search, flightNo: it.notes?.flightNo, request: it.notes?.request }
            : { plan: it.plan, search: it.search },
  };
}

/** Why a hotel booking can't be held now, or null when it can. */
export function holdProblem(b: Booking & { payments: { status: string }[] }, it: Itinerary | null): string | null {
  if (it?.kind !== "HOTEL" || !hotels().hold) return "Only hotel rooms can be held.";
  if (!EDITABLE.includes(b.status) || b.payments.some((p) => p.status === "SUCCESS")) return "Only an unpaid booking can be held.";
  if (it.held) return "This room has already been held once.";
  if (!it.holdAllowed || !it.holdUntil || Date.parse(it.holdUntil) < Date.now() + 10 * 60_000) return "The supplier doesn't allow this room to be held.";
  if (!b.contactEmail || b.travellers === "[]") return "Add the guest and contact details first.";
  if (supplierOf(b) !== supplierMode()) return "This price is from another booking system.";
  return null;
}

/** Keeps a hotel room in the guests' names without paying the supplier yet. Staff only. */
export async function holdHotel(bookingId: string) {
  const b = await db.booking.findUnique({ where: { id: bookingId }, include: { payments: true } });
  if (!b) throw new BookingError("Booking not found", "NOT_FOUND");
  const it = safeJson<Itinerary | null>(b.itinerary, null);
  const why = holdProblem(b, it);
  if (why || it?.kind !== "HOTEL") throw new BookingError(why ?? "This booking can't be held.", "LOCKED");
  // Written down before the supplier is asked, so the reservation is never used twice.
  const held = { at: new Date().toISOString(), until: it.holdUntil! };
  const claimed = await db.booking.updateMany({ where: { id: b.id, updatedAt: b.updatedAt }, data: { itinerary: JSON.stringify({ ...it, held }) } });
  if (!claimed.count) throw new BookingError("This booking has just changed. Please reload the page.", "LOCKED");
  const res = await hotels().hold!(bookRequest(b, it));
  if (res.ok) return held;
  // No hold to show for it. The reference may still have been used, so the room has to be searched again.
  await db.booking.update({ where: { id: b.id }, data: { itinerary: JSON.stringify({ ...it, held: { ...held, released: new Date().toISOString() } }) } });
  throw new BookingError(`The supplier didn't hold the room: ${res.message}. Check it on TripJack, then search again.`, "SUPPLIER");
}

/** Gives a held room back. Staff only. */
export async function releaseHotelHold(bookingId: string) {
  const b = await db.booking.findUnique({ where: { id: bookingId }, include: { payments: true } });
  if (!b) throw new BookingError("Booking not found", "NOT_FOUND");
  const it = safeJson<Itinerary | null>(b.itinerary, null);
  if (it?.kind !== "HOTEL" || !it.held || it.held.released) throw new BookingError("There is no held room to release.", "LOCKED");
  // Money taken means it is a booking to cancel, not a hold to drop.
  if (b.payments.some((p) => p.status === "SUCCESS")) throw new BookingError("This booking has been paid. Cancel it instead.", "LOCKED");
  const p = amendableFor(b);
  if (!p?.cancel) throw new BookingError("Release this room on the supplier's portal.", "UNSUPPORTED");
  const res = await p.cancel(b.supplierRef ?? "", { paid: 0 });
  if (!res.ok) throw new BookingError(`The supplier didn't release the room: ${res.message}`, "SUPPLIER");
  await db.booking.update({ where: { id: b.id }, data: { itinerary: JSON.stringify({ ...it, held: { ...it.held, released: new Date().toISOString() } }) } });
}

/** Books with the supplier after money is secured. If the supplier fails, the money is refunded or waits for approval. */
export async function fulfill(bookingId: string): Promise<CheckoutOutcome> {
  const b = await db.booking.findUnique({ where: { id: bookingId }, include: { payments: true } });
  if (!b) throw new BookingError("Booking not found", "NOT_FOUND");
  if (b.status === "CONFIRMED") return { kind: "confirmed", bookingId };
  if (b.status !== "PENDING_PAYMENT") throw new BookingError("This booking isn't waiting to be booked.", "LOCKED");
  if (!fullyPaid(b)) throw new BookingError("The money held for this booking doesn't cover its total, so it can't be booked.", "UNDERPAID");
  const it = safeJson<Itinerary>(b.itinerary, null as unknown as Itinerary);
  const req = bookRequest(b, it);
  let res: BookResult;
  try {
    // The last look before a supplier is asked for a real booking.
    if (b.payments.some((p) => p.status === "SUCCESS" && noRealMoney(p))) throw new SupplierError("This booking was paid with a test payment, so it can't be booked for real", "TEST_PAYMENT");
    if (b.payments.some((p) => p.status === "SUCCESS" && paidButNotReal(p, b.product))) throw new SupplierError("This booking was paid with real money, but it would only be a test booking", "TEST_SUPPLIER");
    if (supplierOf(b) !== supplierMode()) throw new SupplierError("The booking system was changed after this trip was priced. Please search again", "SUPPLIER_CHANGED");
    const provider = it.kind === "FLIGHT" ? flights() : it.kind === "HOTEL" ? hotels() : it.kind === "CAB" ? cabs() : insurance();
    res = await provider.book(req);
    if (!res.ok || res.status === "FAILED") throw new SupplierError(res.message || "Supplier could not confirm the booking");
  } catch (e) {
    return notBooked(b, e as Error);
  }
  // From here on the supplier has the booking. An error of our own must never look like a failed trip,
  // which would be refunded in full while the ticket still stands.
  try {
    await ensureInvoiceNo(b.id);
    const settled = await settleBooking(b.id, {
      status: res.status === "PENDING" ? "PENDING_PAYMENT" : "CONFIRMED",
      supplierRef: res.supplierRef || b.supplierRef,
      pnr: res.pnr ?? res.confirmationNo,
      ticketNumbers: res.ticketNumbers?.join(", "),
      failureReason: res.status === "PENDING" ? res.message || PENDING_TEXT[b.product] || "Confirmation in progress with the supplier" : null,
    });
    if (!settled) {
      await alertDesk(`booked-closed:${b.id}`, `${b.ref} was booked after it was closed`, [
        `The supplier booked ${b.ref} (${b.title}, supplier reference ${res.supplierRef || b.supplierRef}${res.pnr ? `, PNR ${res.pnr}` : ""}), but it had been closed in the meantime.`,
        "Check it on TripJack and cancel it there if the customer was refunded.",
      ]);
      return { kind: "failed", bookingId: b.id, reason: "This booking was closed while the supplier was confirming it. Our desk will contact you." };
    }
    // Insurance is bought once the ticket is confirmed (a ticket still being issued waits for staff).
    if (it.kind === "FLIGHT" && b.insurance && res.status !== "PENDING") await issueFlightCover(b.id);
    await completeJourney(b.id);
    if (res.status !== "PENDING") await notifyConfirmed(b.id);
    else await tellWaiting(b);
    if (res.status === "PENDING" && res.staffNote) {
      await alertDesk(`pending:${b.id}`, `${b.ref} is paid but not confirmed yet`, [
        `${b.ref} (${b.title}) is paid. ${res.staffNote}`,
        "Check it on TripJack now. Then use Mark as issued, or Refund and close, on the booking in admin.",
      ]);
    }
  } catch (e) {
    const ref = res.supplierRef || b.supplierRef;
    console.error(`[fulfill] ${b.ref} is booked (${ref}), but saving it failed:`, e);
    // Only touches a booking still waiting; one already saved as confirmed stays as it is.
    await settleBooking(b.id, { supplierRef: ref, pnr: res.pnr ?? res.confirmationNo ?? b.pnr, failureReason: PENDING_TEXT[b.product] || "Confirmation in progress with the supplier" }).catch(() => false);
    await alertDesk(`booked-unsaved:${b.id}`, `${b.ref} is booked, but we couldn't finish saving it`, [
      `The supplier accepted ${b.ref} (${b.title}, supplier reference ${ref}${res.pnr ? `, PNR ${res.pnr}` : ""}), then an error on our side stopped the rest (${(e as Error).message}).`,
      "Nothing was refunded. Check it on TripJack and, if it still shows as pending here, use Check with supplier or Mark as issued.",
    ]);
  }
  return { kind: "confirmed", bookingId: b.id };
}

const paidByCompany = async (id: string) => !!(await db.payment.count({ where: { bookingId: id, provider: { in: ["WALLET", "CREDIT"] } } }));

/** Tells the customer that a paid booking isn't happening and where their money is. Never throws. */
async function tellNotBooked(b: Pick<Booking, "id" | "product" | "title">, out: { refunded: number; failed: number }) {
  const back =
    out.refunded <= 0
      ? "Our desk is sending your refund and will email you once it is on its way."
      : (await paidByCompany(b.id).catch(() => false))
        ? `We've returned ${money(out.refunded)} to your company's MaxTravel account.`
        : `We've refunded ${money(out.refunded)} to your original payment method. Banks usually show it within 5 to 7 working days.`;
  await sendBookingNote(b.id, "Booking not confirmed", "We couldn't confirm your booking", [`The ${b.product === "FLIGHT" ? "airline" : "supplier"} couldn't confirm ${b.title}.`, back]).catch((e) => console.error("failure email failed", e));
}

/** Paid, but the supplier needs more time: otherwise the customer hears nothing at all until it is settled. Never throws. */
async function tellWaiting(b: Pick<Booking, "id" | "title">) {
  await sendBookingNote(b.id, "Payment received", "We're confirming your booking", [
    `We've received your payment for ${b.title} and are waiting for the final confirmation. You don't need to pay or book again.`,
    "We'll email you as soon as it is confirmed. If it can't be confirmed, you'll get your money back.",
  ]).catch((e) => console.error("waiting email failed", e));
}

/** The supplier said no, or didn't answer clearly, to a paid booking. */
async function notBooked(b: Booking, e: Error): Promise<CheckoutOutcome> {
  const reason = e.message;
  if (isUncertain(e)) {
    // The supplier didn't answer in time. The booking may exist, so it waits as paid-and-pending and
    // is checked again by the background job (or staff) instead of being refunded as failed.
    await ensureInvoiceNo(b.id);
    await settleBooking(b.id, { failureReason: PENDING_TEXT[b.product] || "Confirmation in progress with the supplier" });
    await tellWaiting(b);
    await alertDesk(`pending:${b.id}`, `Supplier didn't answer for ${b.ref}`, [
      `${b.ref} (${b.title}) is paid, but the supplier didn't answer when we booked it (${reason}).`,
      "It will be checked again every few minutes. If it isn't confirmed soon, check it on TripJack.",
    ]);
    return { kind: "confirmed", bookingId: b.id };
  }
  // Only the one who closes the booking refunds it.
  const told = "The booking couldn't be confirmed. We're returning the money and will email you.";
  if (!(await settleBooking(b.id, { status: "FAILED", failureReason: reason }))) return { kind: "failed", bookingId: b.id, reason: told };
  await releasePromo(b.id);
  const out = await refundBooking(b.id, "Refund: supplier booking failed");
  await tellNotBooked(b, out);
  await alertDesk(`failed:${b.id}`, `Booking failed for ${b.ref}`, [
    `The supplier couldn't confirm ${b.ref} (${b.title}): ${reason}.`,
    out.waiting ? `The refund of ${money(out.waiting)} waits for your approval: open the booking in admin and press Send refund, or retry the supplier first.` : out.failed > 0 ? `The automatic refund of ${money(out.failed)} failed, so it has to be refunded by hand.` : `${money(out.refunded)} was refunded automatically.`,
  ]);
  return { kind: "failed", bookingId: b.id, reason: told };
}

/**
 * After the flight is booked: buys the TripSafe policy picked at checkout. If TripSafe can't issue
 * it, the flight stays booked and only the insurance amount is refunded.
 */
export async function issueFlightCover(bookingId: string) {
  const b = await db.booking.findUnique({ where: { id: bookingId } });
  const cover = safeJson<FlightCover | null>(b?.insurance ?? null, null);
  if (!b || !cover || cover.status !== "SELECTED") return cover;
  // Claimed before the insurer is asked, and only on a confirmed flight, so a cancellation at the same
  // moment can't refund a policy that is then issued, and it is never bought twice.
  const issuing = JSON.stringify({ ...cover, status: "ISSUING" } satisfies FlightCover);
  const claimed = await db.booking.updateMany({ where: { id: b.id, status: "CONFIRMED", insurance: b.insurance }, data: { insurance: issuing } });
  if (!claimed.count) return safeJson<FlightCover | null>((await db.booking.findUnique({ where: { id: b.id } }))?.insurance ?? null, null);
  const save = (c: FlightCover) => db.booking.update({ where: { id: b.id }, data: { insurance: JSON.stringify(c) } });
  try {
    const res = await insurance().book({
      supplierRef: `INS${b.ref}`,
      amount: cover.net,
      travellers: safeJson<Traveller[]>(b.travellers, []),
      contact: { email: b.contactEmail ?? "", phone: b.contactPhone ?? "", name: b.contactName ?? "" },
      extra: { plan: cover.plan, search: cover.search },
    });
    if (!res.ok || res.status === "FAILED") throw new SupplierError(res.message || "TripSafe couldn't issue the policy");
    const next: FlightCover = {
      ...cover,
      status: res.status === "PENDING" ? "PENDING" : "ISSUED",
      supplierRef: res.supplierRef,
      policies: res.confirmationNo,
      reason: res.status === "PENDING" ? res.message : undefined,
    };
    await save(next);
    return next;
  } catch (e) {
    // Only the insurer's own "no" is refunded. Without a clear answer the policy may exist.
    if (!(e instanceof SupplierError) || isUncertain(e)) {
      const next: FlightCover = { ...cover, status: "PENDING", reason: "The policy is being confirmed with the insurer" };
      await save(next);
      await alertDesk(`cover-unclear:${b.id}`, `Travel insurance for ${b.ref} got no clear answer`, [
        `${b.ref} (${b.title}) is booked, but we don't know whether its insurance was issued (${(e as Error).message}).`,
        "Nothing was refunded. Check the policy on TripJack and refund the insurance by hand if it wasn't issued.",
      ]);
      return next;
    }
    const back = await insuranceShare(b);
    const next: FlightCover = { ...cover, status: "FAILED", reason: e.message, refunded: back };
    await save(next);
    await refundPart(b.id, back, `Refund for travel insurance that couldn't be issued (${b.ref})`);
    console.warn(`[cover] ${b.ref}: policy not issued, refunded ${back}:`, e.message);
    return next;
  }
}

/** What the shopper really paid for the insurance: a percentage promo code covered part of it. */
async function insuranceShare(b: Booking) {
  const promo = b.promoCode ? await db.promoCode.findUnique({ where: { code: b.promoCode } }) : null;
  let discount = b.discount;
  if (promo) {
    const res = evaluatePromo({ ...promo, active: true, usageLimit: null, minOrder: 0, validTo: null }, { product: b.product, channel: b.channel as "B2C" | "CORPORATE", amount: b.total + b.discount - b.insuranceTotal, userBookings: 0, userUses: -1 });
    if (res.ok) discount = Math.min(b.discount, res.discount);
  }
  return Math.max(0, Math.round(b.insuranceTotal - (b.discount - discount)));
}

/** Refunds part of a paid booking (the booking itself stays paid and confirmed). */
export async function refundPart(bookingId: string, amount: number, note: string) {
  if (!(amount > 0)) return { refunded: 0, failed: 0, errors: [] as string[] };
  return refundMoney(bookingId, note, amount);
}

/**
 * Returns money to wherever it came from (gateway, wallet, or credit line). With no amount, everything
 * still held is returned; money already refunded (for example insurance that couldn't be issued) is
 * never sent twice, because each payment records what has gone back.
 */
export async function refundBooking(bookingId: string, note: string, amount?: number) {
  return refundMoney(bookingId, note, amount);
}

/* ---------------- Paid bookings still being confirmed ---------------- */

/** How long booking with the supplier may take before a paid booking without an answer counts as stuck. */
const STUCK_MS = 10 * 60_000;

/** Paid, and waiting on the supplier or stuck because the server stopped halfway through booking it. */
export function paidPending(b: Pick<Booking, "status" | "invoiceNo" | "updatedAt"> & { payments: { status: string }[] }) {
  return b.status === "PENDING_PAYMENT" && b.payments.some((p) => p.status === "SUCCESS") && (!!b.invoiceNo || Date.now() - b.updatedAt.getTime() > STUCK_MS);
}

/** Admin: the supplier confirmed outside the app (e.g. TripSafe issued on TripJack). Records the reference and confirms. */
export async function markIssued(bookingId: string, confirmationNo: string) {
  const b = await db.booking.findUnique({ where: { id: bookingId }, include: { payments: true } });
  if (!b) throw new BookingError("Booking not found", "NOT_FOUND");
  if (!paidPending(b)) throw new BookingError("Only paid bookings that are still being confirmed can be marked as issued.", "LOCKED");
  const ref = confirmationNo.trim();
  if (ref.length < 4) throw new BookingError("Enter the policy or confirmation number.", "VALIDATION");
  if (!fullyPaid(b)) throw new BookingError("Part of this booking's payment has been refunded, so it can't be marked as issued.", "UNDERPAID");
  await ensureInvoiceNo(b.id);
  if (!(await settleBooking(b.id, { status: "CONFIRMED", pnr: ref, failureReason: null }))) throw new BookingError("Someone else has just settled this booking.", "LOCKED");
  if (b.product === "FLIGHT" && b.insurance) await issueFlightCover(b.id);
  await notifyConfirmed(b.id);
  return ref;
}

/** Confirmation by email, plus SMS and WhatsApp where those are set up. Never throws. */
async function notifyConfirmed(id: string) {
  await sendBookingConfirmation(id).catch((e) => console.error("confirmation email failed", e));
  await sendBookingMessages(id);
}

/**
 * Asks the supplier again about a paid booking whose confirmation was pending. Confirms it when the
 * supplier has; refunds it when the supplier says it failed; otherwise leaves it waiting.
 */
export async function recheckSupplier(bookingId: string) {
  const b = await db.booking.findUnique({ where: { id: bookingId }, include: { payments: true } });
  if (!b) throw new BookingError("Booking not found", "NOT_FOUND");
  if (!paidPending(b)) throw new BookingError("This booking isn't waiting on the supplier.", "LOCKED");
  // The supplier it was booked with, whatever the site uses now.
  const p = canCheckPolicy(b) ? { status: policyStatus } : amendableFor(b);
  if (!p?.status) throw new BookingError("This supplier can't be re-checked automatically. Confirm it on the supplier's portal, then mark it as issued.", "UNSUPPORTED");
  const res = await p.status(b.supplierRef ?? "");
  if (res.status === "CONFIRMED") {
    await ensureInvoiceNo(b.id);
    const settled = await settleBooking(b.id, { status: "CONFIRMED", pnr: res.pnr ?? res.confirmationNo ?? b.pnr, ticketNumbers: res.ticketNumbers?.join(", ") || b.ticketNumbers, failureReason: null });
    if (!settled) throw new BookingError("Someone else has just settled this booking.", "LOCKED");
    if (b.product === "FLIGHT" && b.insurance) await issueFlightCover(b.id);
    await notifyConfirmed(b.id);
  } else if (res.status === "FAILED") {
    await failPaidPending(b.id, res.message || "The supplier couldn't confirm the booking");
  }
  return res.status;
}

/** Closes a paid booking the supplier couldn't confirm, refunding everything still held. */
async function failPaidPending(bookingId: string, reason: string) {
  if (!(await settleBooking(bookingId, { status: "FAILED", failureReason: reason }))) throw new BookingError("Someone else has just settled this booking.", "LOCKED");
  await releasePromo(bookingId);
  const b = await db.booking.findUniqueOrThrow({ where: { id: bookingId } });
  const out = await refundBooking(b.id, `Refund: ${b.ref} couldn't be confirmed`);
  await tellNotBooked(b, out);
  return out;
}

/** Admin: the supplier will not confirm a paid booking. Refunds it and closes it. */
export async function refundAndClose(bookingId: string, reason: string) {
  const b = await db.booking.findUnique({ where: { id: bookingId }, include: { payments: true } });
  if (!b) throw new BookingError("Booking not found", "NOT_FOUND");
  if (!paidPending(b)) throw new BookingError("Only paid bookings that are still being confirmed can be refunded and closed.", "LOCKED");
  return failPaidPending(b.id, reason || "Not confirmed by the supplier");
}

/**
 * Background job: re-checks paid bookings still waiting on the supplier and tells the desk about any
 * that have waited more than 30 minutes.
 */
export async function recheckPendingBookings() {
  const list = await db.booking.findMany({
    where: { status: "PENDING_PAYMENT", invoiceNo: { not: null }, product: { in: ["FLIGHT", "HOTEL", "CAB", "INSURANCE"] } },
    include: { payments: true },
    take: 50,
  });
  const out = { checked: 0, confirmed: 0, failed: 0 };
  // Paid, but the server stopped before the supplier answered: nobody knows whether it was booked, so
  // staff have to look. (Booking it again by itself could buy two tickets.)
  const stuck = await db.booking.findMany({
    where: { status: "PENDING_PAYMENT", invoiceNo: null, updatedAt: { lt: new Date(Date.now() - STUCK_MS) }, payments: { some: { status: "SUCCESS" } } },
    take: 50,
  });
  for (const b of stuck) {
    await alertDesk(`paid-stuck:${b.id}`, `${b.ref} is paid but was never confirmed`, [
      `${b.ref} (${b.title}) was paid, but booking it with the supplier didn't finish.`,
      "Check it on TripJack. If it is booked there, use Mark as issued. If not, use Refund and close.",
    ], { everyMinutes: 120 });
  }
  // A refund that was being sent when the server stopped: nobody knows whether the gateway got it.
  const lost = await db.payment.findMany({ where: { refundingAt: { lt: new Date(Date.now() - STUCK_MS) }, refundError: null }, include: { booking: true }, take: 50 });
  for (const p of lost) {
    await db.payment.updateMany({ where: { id: p.id, refundError: null, refundingAt: { not: null } }, data: { refundError: "A refund was started but never finished. Check the gateway dashboard before sending it again" } });
    await alertDesk(`refund-lost:${p.id}`, `Refund not confirmed for ${p.booking.ref}`, [
      `A refund for ${p.booking.ref} (${p.booking.title}) was started, but we never saw it finish.`,
      "Check payment on the gateway dashboard, refund it there if it hasn't gone back, then use Mark refund done.",
    ]);
  }
  for (const b of list) {
    if (!paidPending(b) || (b.product === "INSURANCE" && !canCheckPolicy(b))) continue; // the rest of the policies: flagInsurance
    out.checked++;
    try {
      const st = await recheckSupplier(b.id);
      if (st === "CONFIRMED") out.confirmed++;
      if (st === "FAILED") out.failed++;
      if (st === "PENDING" && Date.now() - b.updatedAt.getTime() > 30 * 60_000) {
        await alertDesk(`pending-long:${b.id}`, `${b.ref} is still waiting on the supplier`, [
          `${b.ref} (${b.title}) is paid and has waited more than 30 minutes for the supplier to confirm.`,
          "Check it on TripJack. If it won't be confirmed, use Refund and close on the booking.",
        ], { everyMinutes: 120 });
      }
    } catch (e) {
      console.warn(`[recheck] ${b.ref}:`, (e as Error).message);
      if (!(e instanceof BookingError) && Date.now() - b.updatedAt.getTime() > LONG_MS) {
        await alertDesk(`recheck-fails:${b.id}`, `We can't check ${b.ref} with the supplier`, [
          `${b.ref} (${b.title}) is paid and still waiting, and asking the supplier about it keeps failing (${(e as Error).message}).`,
          "Check it on TripJack. Then use Mark as issued, or Refund and close, on the booking.",
        ], { everyMinutes: 120 });
      }
    }
  }
  await flagInsurance();
  return out;
}

/** A policy TripSafe has taken an order for. Before that the reference is our own (INS...), which TripSafe doesn't know. */
const canCheckPolicy = (b: Pick<Booking, "product" | "supplier" | "itinerary" | "supplierRef">) => b.product === "INSURANCE" && supplierOf(b) === "TRIPJACK" && !!b.supplierRef && !b.supplierRef.startsWith("INS");

/** A paid booking waiting longer than this is worth a person's time. */
const LONG_MS = 30 * 60_000;

/** Not every policy can be checked automatically, so the desk hears about the ones that are still not issued. */
async function flagInsurance() {
  const before = new Date(Date.now() - LONG_MS);
  const own = await db.booking.findMany({ where: { product: "INSURANCE", status: "PENDING_PAYMENT", invoiceNo: { not: null }, updatedAt: { lt: before }, payments: { some: { status: "SUCCESS" } } }, take: 50 });
  for (const b of own) {
    await alertDesk(`policy-waiting:${b.id}`, `${b.ref} is paid but its policy isn't issued`, [
      `${b.ref} (${b.title}) is paid and the policy is still waiting.`,
      "Issue it on TripJack and use Mark as issued, or use Refund and close.",
    ], { everyMinutes: 6 * 60 });
  }
  // Cover sold with a flight. "Selected" means the insurer was never asked, because the server stopped in between.
  const open = await db.booking.findMany({
    where: { product: "FLIGHT", status: "CONFIRMED", updatedAt: { lt: before }, travelDate: { gte: new Date(Date.now() - 24 * 3600_000) }, OR: ["SELECTED", "ISSUING", "PENDING"].map((s) => ({ insurance: { contains: `"status":"${s}"` } })) },
    take: 50,
  });
  for (const b of open) {
    const cover = safeJson<FlightCover | null>(b.insurance, null);
    if (cover?.status === "SELECTED" && !tooLate(b)) {
      await issueFlightCover(b.id);
      continue;
    }
    await alertDesk(`cover-waiting:${b.id}`, `Travel insurance for ${b.ref} isn't issued yet`, [
      `${b.ref} (${b.title}) is confirmed, but the insurance paid for with it is still not issued.`,
      "Check the policy on TripJack before the trip starts, and refund the insurance by hand if it can't be issued.",
    ], { everyMinutes: 24 * 60 });
  }
}

/* ---------------- Payments nobody told us about ---------------- */

const lastAsked = new Map<string, number>();
/** Razorpay can still complete a payment days after it was started. */
const OPEN_PAYMENT_DAYS = 5;

/**
 * Background job: asks the gateway about payments that were started and never settled. The customer may
 * have paid and closed the page while the gateway's own message to us got lost. Newer payments are asked
 * about often, older ones less and less.
 */
export async function recheckOpenPayments(now = Date.now()) {
  const list = await db.payment.findMany({
    where: { status: { in: ["INITIATED", "SUPERSEDED", "FAILED"] }, provider: { in: ["RAZORPAY", "PHONEPE", "PAYGLOCAL"] }, gid: { not: null }, createdAt: { gt: new Date(now - OPEN_PAYMENT_DAYS * 86400_000), lt: new Date(now - 3 * 60_000) } },
    include: { booking: { select: { ref: true } } },
    orderBy: { createdAt: "desc" },
    take: 500,
  });
  const out = { asked: 0, found: 0 };
  let error: { ref: string; message: string } | null = null;
  const ids = new Set(list.map((p) => p.id));
  for (const id of lastAsked.keys()) if (!ids.has(id)) lastAsked.delete(id);
  for (const p of list) {
    const age = now - p.createdAt.getTime();
    if (out.asked >= 40 || now - (lastAsked.get(p.id) ?? 0) < Math.max(4 * 60_000, age / 4)) continue;
    // One taken with test keys can't be looked up with live ones, or the other way round.
    const g = gatewayFor(p.provider);
    if (!g || (p.test ?? false) !== testPayment(p.provider)) continue;
    lastAsked.set(p.id, now);
    out.asked++;
    try {
      const s = await g.status({ gid: p.gid, merchantTxnId: p.merchantTxnId, statusUrl: p.statusUrl });
      // A failed try can be followed by a good one on the same page, so it only counts once the page is old.
      if (s.status === "PENDING" || (s.status === "FAILED" && age < LONG_MS)) continue;
      const r = await handlePaymentResult({ provider: p.provider as CallbackResult["provider"], merchantTxnId: p.merchantTxnId, gid: p.gid ?? undefined, status: s.status, amount: s.amount, currency: s.currency, method: s.method, raw: s.raw });
      if (s.status === "SUCCESS") {
        out.found++;
        console.warn(`[payments] ${p.booking.ref}: found a payment the gateway never told us about (${r.status})`);
      }
    } catch (e) {
      error = { ref: p.booking.ref, message: (e as Error).message };
      console.warn(`[payments] ${p.booking.ref}: couldn't ask the gateway:`, (e as Error).message);
    }
  }
  if (error) {
    await alertDesk("payment-check", "We can't check payments with the gateway", [
      `Asking the payment gateway about unfinished payments failed, last for ${error.ref} (${error.message}).`,
      "If it keeps failing, compare the payments on the gateway dashboard with the bookings here.",
    ], { everyMinutes: 180 });
  }
  return out;
}

/**
 * Asks PhonePe about the payment a customer is waiting on. PhonePe's return link proves nothing and a UPI
 * payment can take a minute, so the waiting page asks through here. At most every four seconds per payment.
 */
export async function checkWaitingPayment(bookingId: string, now = Date.now()) {
  const p = await db.payment.findFirst({ where: { bookingId }, orderBy: { createdAt: "desc" } });
  if (!p || p.provider !== "PHONEPE" || p.status !== "INITIATED" || (p.test ?? false) !== testPayment(p.provider)) return;
  if (now - (lastAsked.get(p.id) ?? 0) < 4_000) return;
  lastAsked.set(p.id, now);
  await handlePaymentResult(await phonepeResult(p.merchantTxnId));
}

/* ---------------- Corporate approvals ---------------- */

/**
 * Before booking a failed trip again: the airline's hold has usually run out by then. Takes a new one at
 * the same price, or returns why the trip can't be booked for the money that is held.
 */
export async function renewForRetry(bookingId: string): Promise<string | null> {
  const b = await db.booking.findUniqueOrThrow({ where: { id: bookingId } });
  const late = tooLate(b);
  if (late) return "The trip has already started, so it can't be booked any more. Refund it.";
  const it = safeJson<Itinerary>(b.itinerary, null as unknown as Itinerary);
  if (it.kind !== "FLIGHT" || !it.sessionExpiresAt || Date.parse(it.sessionExpiresAt) > Date.now() + 30_000) return null;
  const { r, next, priceIds, extras } = await reviewAgain(b, it);
  if (r.total - b.supplierFare >= 1) return `The airline now asks ${money(r.total)} instead of ${money(b.supplierFare)}, so the payment held doesn't cover it. Refund it and ask the customer to book again.`;
  if (extras && (extras.dropped.length || extras.gone.length || extras.addonsTotal - b.addonsTotal >= 1)) return "The seats or extras the customer picked aren't available at the same price any more. Refund it and ask the customer to book again.";
  const w = await db.booking.updateMany({
    where: { id: b.id, status: "FAILED", updatedAt: b.updatedAt },
    data: { supplierRef: r.supplierRef, supplierItemId: priceIds.join(","), itinerary: JSON.stringify(next), ...(extras ? { addons: JSON.stringify(extras.addons), travellers: JSON.stringify(extras.travellers) } : {}) },
  });
  return w.count ? null : "This booking has just changed. Please reload the page.";
}

/** `seen`: the fingerprint of the trip on the approver's page, so nobody approves a version they never saw. */
export async function approveBooking(bookingId: string, approverId: string, note?: string, seen?: string) {
  const b = await db.booking.findUnique({ where: { id: bookingId }, include: { company: true } });
  if (!b || b.status !== "PENDING_APPROVAL") throw new BookingError("Nothing to approve", "LOCKED");
  if (b.companyId) assertActiveCompany(b.company);
  // Nobody signs off their own trip, or one they booked for someone else. That goes for admins too.
  if (b.travellerUserId === approverId || b.userId === approverId) throw new BookingError("You can't approve a trip you booked or are travelling on. Someone else in your company has to.", "SELF_APPROVAL");
  if (b.submittedById === approverId) throw new BookingError("You can't approve a trip you sent for approval yourself. Someone else in your company has to.", "SELF_APPROVAL");
  if (seen !== undefined && seen !== paymentFingerprint(b)) throw new BookingError("This trip has changed since you opened the page. Please reload it and check the new details.", "LOCKED");
  const w = await db.booking.updateMany({ where: { id: b.id, status: "PENDING_APPROVAL", updatedAt: b.updatedAt }, data: { status: "DRAFT", approvedById: approverId, approvedAt: new Date(), approvalNote: note || null, failureReason: null } });
  if (!w.count) throw new BookingError("Nothing to approve", "LOCKED"); // someone else decided it a moment ago
  if (!b.company || b.company.billingMode === "CARD") return { kind: "approval" as const, bookingId: b.id, violations: [] };
  // Approvals can take hours, and the airline holds a price for minutes.
  try {
    const now = await db.booking.findUniqueOrThrow({ where: { id: b.id } });
    await assertSoldOnline(now);
    assertSameSupplier(now);
    await renewOffer(now, safeJson<Itinerary>(now.itinerary, null as unknown as Itinerary));
  } catch (e) {
    if (!(e instanceof BookingError || e instanceof SupplierError)) throw e;
    const now = await db.booking.findUniqueOrThrow({ where: { id: b.id } });
    // Another total needs a new approval, so writeEdit has taken this one back.
    if (!now.approvedAt) throw new BookingError(e.message, "FARE_CHANGED");
    // A free seat that was taken meanwhile doesn't stop the trip: it was approved at this same total.
    if (e.code !== "SEAT") {
      const reason = e instanceof SupplierError ? e.forShopper : e.message;
      if (reason !== e.message) console.warn(`[approve] ${b.ref}:`, e.message);
      await db.booking.updateMany({ where: { id: b.id, status: "DRAFT", ...UNPAID }, data: { status: "PAYMENT_FAILED", failureReason: reason } });
      return { kind: "failed" as const, bookingId: b.id, reason };
    }
  }
  return chargeCompany(b.id);
}

export async function rejectBooking(bookingId: string, approverId: string, note?: string) {
  const b = await db.booking.findUnique({ where: { id: bookingId } });
  if (!b || b.status !== "PENDING_APPROVAL") throw new BookingError("Nothing to reject", "LOCKED");
  const w = await db.booking.updateMany({ where: { id: b.id, status: "PENDING_APPROVAL" }, data: { status: "REJECTED", approvedById: approverId, approvedAt: new Date(), approvalNote: note || null, failureReason: note || "Rejected by approver" } });
  if (!w.count) throw new BookingError("Nothing to reject", "LOCKED");
  return db.booking.findUniqueOrThrow({ where: { id: b.id } });
}

/* ---------------- Helpers for UI ---------------- */

export function placeName(code: string) {
  return airportOf(code)?.city ?? CITY_BY_CODE[code]?.name ?? code;
}
