// TripJack Cabs API v2 adapter (docs/tripjack-cabs-api.md, from "Cabs API Documentation - v2").
// Flow: place search -> lat/long -> /cabs/v2/quotes -> /cabs/v2/booking -> /cabs/v1/payment/create
// (debits the MaxTravel TripJack wallet) -> /cabs/v1/booking/details. Cancellation goes through
// /cabs/v1/amendment. Base URL and key come from env; nothing is hard-coded.
import { OFFER } from "@/lib/site/offer";
import { isUncertain, SupplierError } from "../types";
import { TtlMap } from "@/lib/ttl-map";
import { BRAND } from "@/lib/brand";
import { tripjackKey, tripjackPayUserId } from "./account";
import { parseAnswer } from "./client";
import type { BookResult, CabOption, CabPolicyRule, CabProvider, CabSearch, PlaceSuggestion } from "../types";

const BASE = () => (process.env.TRIPJACK_CABS_BASE_URL || "https://apitest-cabs.tripjack.com").replace(/\/$/, "");
// One TripJack key covers flights, hotels, cabs and TripSafe.
const KEY = () => tripjackKey();

type Envelope<T> = { success?: boolean; message?: string; data?: T; error?: { code?: string; message?: string } | string; errorCode?: string; status?: number };

export async function tjCabs<T>(method: "GET" | "POST", path: string, body?: unknown, timeoutMs = 40000): Promise<T> {
  const key = KEY();
  if (!key) throw new SupplierError("TRIPJACK_API_KEY is not set", "CONFIG");
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${BASE()}${path}`, {
      method,
      headers: { "Content-Type": "application/json", apikey: key },
      body: method === "POST" ? JSON.stringify(body ?? {}) : undefined,
      signal: ctrl.signal,
      cache: "no-store",
    });
    const json = parseAnswer(await res.text(), res) as Envelope<T>;
    if (!res.ok || json.success === false) {
      const err = typeof json.error === "object" ? json.error : undefined;
      const msg = err?.message || json.message || (typeof json.error === "string" ? json.error : "") || `Cab booking error ${res.status}`;
      throw SupplierError.said(msg, err?.code || json.errorCode || `HTTP_${res.status}`, json, res.status);
    }
    return json.data as T;
  } catch (e) {
    if (e instanceof SupplierError) throw e;
    if ((e as Error).name === "AbortError") throw new SupplierError("The cab service took too long to answer", "TIMEOUT");
    throw new SupplierError(`Cab request failed: ${(e as Error).message}`, "NETWORK");
  } finally {
    clearTimeout(t);
  }
}

/* ---------------- Locations ---------------- */

export interface TjLocation {
  type: "location";
  displayAddress: string;
  lat: string;
  long: string;
  address: { city?: string; country?: string; postalCode?: string; subLocality?: string };
}

// What a place id stands for is always the supplier's own answer. Nothing a visitor typed is kept here,
// so one visitor can't change the address another one sees or books.
type Spot = Omit<TjLocation, "displayAddress">;
const SPOTS = new TtlMap<Spot>(6 * 3600_000, 5000);
const LABELS = new TtlMap<string>(24 * 3600_000, 20_000);
const tidy = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, 300);

const IN_INDIA = /,\s*(india|bharat)\.?$/i;

async function places(input: string): Promise<PlaceSuggestion[]> {
  if (input.trim().length < 2) return [];
  const d = await tjCabs<{ places?: { id: string; displayLabel?: string; name?: string; value?: string; order?: number }[] }>("POST", "/cabs/v1/google-places", { input: tidy(input) });
  const list = (d?.places ?? [])
    .slice()
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .map((p) => ({ id: p.value || p.id, label: p.displayLabel || p.name || "" }))
    .filter((p) => p.id && p.label);
  for (const p of list) LABELS.set(p.id, p.label);
  // "Hyderabad Airport" is also in Pakistan. Places in India come first; without trips abroad, only those.
  const [home, abroad] = [list.filter((p) => IN_INDIA.test(p.label)), list.filter((p) => !IN_INDIA.test(p.label))];
  return OFFER.international || !home.length ? [...home, ...abroad] : home;
}

/** Cabs run where the site sells trips. A place without a country is let through. */
function inArea(spot: Spot, label: string) {
  const c = spot.address.country?.trim();
  if (OFFER.international || !c || /^(in|ind|india)$/i.test(c)) return;
  throw new SupplierError(`"${label.slice(0, 80)}" is outside India. Please pick a place in India.`, "PLACE_NOT_FOUND");
}

async function resolve(typed: string, placeId?: string): Promise<TjLocation> {
  const label = tidy(typed);
  let id = placeId;
  let display = id ? LABELS.get(id) : undefined;
  if (!id || !display) {
    // The id and the name come from the browser separately. When we don't remember the pair, the name is
    // looked up, and a name that doesn't belong to the id wins over the id: it is what the customer reads.
    const found = await places(label);
    const hit = found.find((p) => p.id === id) ?? found[0];
    if (!hit) throw new SupplierError(`We couldn't find "${label.slice(0, 80)}". Pick a place from the suggestions.`, "PLACE_NOT_FOUND");
    id = hit.id;
    display = hit.label;
  }
  const known = SPOTS.get(id);
  if (known) inArea(known, label);
  if (known) return { ...known, displayAddress: display };
  const d = await tjCabs<{ location?: { lat: number; lng: number }; address?: { city?: string; country?: string; postalCode?: string } }>("POST", "/cabs/v1/get-lat-long", { placeId: id });
  if (!d?.location) throw new SupplierError(`We couldn't locate "${label.slice(0, 80)}".`, "PLACE_NOT_FOUND");
  const spot: Spot = {
    type: "location",
    lat: String(d.location.lat),
    long: String(d.location.lng),
    address: { city: d.address?.city, country: d.address?.country, postalCode: d.address?.postalCode },
  };
  SPOTS.set(id, spot);
  inArea(spot, label);
  return { ...spot, displayAddress: display };
}

/* ---------------- Quotes ---------------- */

interface TjQuote {
  vendorId: number | string;
  vehicleCategoryId?: number | string;
  vehicleTypeId?: number | string;
  quotationId: string;
  quoteChildId: string;
  fareBreakup?: { onwardFare?: number; backwardFare?: number; totalFare?: number; onwardTax?: number; backwardTax?: number; totalTax?: number };
  benefits?: string[];
  policies?: {
    amendmentPolicy?: string;
    cancellationPolicy?: CabPolicyRule[];
    inclusions?: string[];
    exclusions?: string[];
    baggagePolicy?: string[];
    waitingTime?: string;
    termsAndPolicies?: string[];
    meetAndGreet?: string[];
  };
  paxCount?: number;
  luggageCount?: number;
  model?: string;
}
interface TjVehicleGroup {
  vehicleType: string;
  vehicleCategory?: string;
  label?: string;
  modelName?: string | null;
  paxCapacity?: string | number;
  luggageCapacity?: string | number;
  vehicleImages?: string[];
  similarType?: string;
  quotes: TjQuote[];
}
interface TjQuoteData {
  journeyInfo: { journeyType: string; tripType: string; pickupDateTime: string; returnDateTime?: string; distance?: string; duration?: number; journeyLeg?: string };
  routeDetails: { isDomestic?: boolean; origin: TjLocation; destination: TjLocation };
  quotesInfo?: TjVehicleGroup[];
}

export const JOURNEY: Record<CabSearch["tripType"], string> = { AIRPORT: "airport_transfer", ONEWAY: "outstation", ROUND: "outstation", HOURLY: "local" };

export function categoryOf(g: Pick<TjVehicleGroup, "vehicleType" | "vehicleCategory" | "label">): CabOption["category"] {
  const t = `${g.vehicleType} ${g.vehicleCategory ?? ""} ${g.label ?? ""}`.toLowerCase();
  if (/tempo|traveller|van|bus|coach|minibus/.test(t)) return "TEMPO";
  if (/premium|luxury|executive|limo|business|first/.test(t)) return "PREMIUM";
  if (/suv|muv|innova|ertiga|xl/.test(t)) return "SUV";
  if (/hatch|mini|compact/.test(t)) return "HATCHBACK";
  return "SEDAN";
}

const num = (v: unknown, d = 0) => {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? ""));
  return Number.isFinite(n) ? n : d;
};
const slug = (s: unknown) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/**
 * The lowest all-in rupee fare that can be real for a trip of this length. TripJack sends fares in
 * rupees with no currency field; its test server (and a misconfigured vendor) can send ₹21 for 37 km,
 * which is a placeholder or a foreign-currency number, never a bookable Indian cab fare. Quotes under
 * this floor are dropped rather than shown.
 */
export function cabFareFloor(distanceKm: number, journeyType?: string, legs = 1) {
  if (journeyType === "local") return 400;
  return Math.max(200, Math.round(distanceKm * 6 * Math.max(1, legs)));
}

let floorWarned = 0;

/**
 * What a customer should choose from: a car shown twice with the same terms is listed once, at its lowest
 * fare, and fares many times the cheapest (a ₹1.8 lakh limousine beside a ₹1,700 sedan) are left out.
 */
function sensible(list: CabOption[]): CabOption[] {
  const top = Math.min(...list.map((c) => c.total)) * 15;
  const seen = new Set<string>();
  return [...list]
    .sort((a, b) => a.total - b.total)
    .filter((c) => {
      const key = JSON.stringify([c.label, c.model, c.seats, c.bags, c.freeCancelHours, c.waitingTime, c.inclusions, c.exclusions]);
      if (c.total > top || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

/** Turns a /cabs/v2/quotes response into normalised cab options. Exported for tests. */
export function mapQuotes(d: TjQuoteData): CabOption[] {
  const distanceKm = Math.round(num(String(d.journeyInfo?.distance ?? "").replace(/[^\d.]/g, "")));
  const durationMin = Math.round(num(d.journeyInfo?.duration));
  const out: CabOption[] = [];
  for (const g of d.quotesInfo ?? []) {
    for (const q of g.quotes ?? []) {
      const fb = q.fareBreakup ?? {};
      const total = num(fb.totalFare, num(fb.onwardFare) + num(fb.backwardFare));
      if (!total) continue;
      const floor = cabFareFloor(distanceKm, d.journeyInfo?.journeyType, d.journeyInfo?.tripType === "roundtrip" && !fb.backwardFare ? 2 : 1);
      if (total < floor) {
        if (Date.now() - floorWarned > 10 * 60_000) {
          floorWarned = Date.now();
          console.warn(`[cabs] dropped a ₹${total} quote for ${distanceKm} km (below the ₹${floor} sanity floor; test or unconverted fare)`);
        }
        continue;
      }
      const rules = (q.policies?.cancellationPolicy ?? []).slice().sort((a, b) => b.minHours - a.minHours);
      const fullRefund = rules.filter((r) => num(r.refundPercentage) >= 100).sort((a, b) => a.minHours - b.minHours)[0];
      out.push({
        id: [slug(g.vehicleType), slug(g.vehicleCategory), slug(q.vendorId)].join("|"),
        category: categoryOf(g),
        label: g.label || [g.vehicleCategory, g.vehicleType].filter(Boolean).join(" "),
        model: g.similarType || g.modelName || q.model || g.vehicleType,
        seats: num(q.paxCount, num(g.paxCapacity, 4)),
        bags: num(q.luggageCount, num(g.luggageCapacity, 2)),
        total: Math.round(total),
        taxes: fb.totalTax != null ? num(fb.totalTax) : undefined,
        onwardFare: fb.onwardFare != null ? num(fb.onwardFare) : undefined,
        returnFare: fb.backwardFare != null ? num(fb.backwardFare) : undefined,
        distanceKm,
        durationMin,
        inclusions: [...(q.policies?.inclusions ?? []), ...(q.benefits ?? [])],
        exclusions: q.policies?.exclusions ?? [],
        freeCancelHours: fullRefund ? fullRefund.minHours : -1,
        cancellation: rules.length ? rules : undefined,
        waitingTime: q.policies?.waitingTime,
        meetAndGreet: q.policies?.meetAndGreet?.[0],
        terms: [...(q.policies?.baggagePolicy ?? []), ...(q.policies?.termsAndPolicies ?? []), ...(q.policies?.amendmentPolicy ? [q.policies.amendmentPolicy] : [])],
        vendor: "MaxTravel cab partner",
        image: g.vehicleImages?.[0]?.replace(/\s+/g, ""),
        quote: {
          quotationId: q.quotationId,
          quoteChildId: q.quoteChildId,
          vendorId: q.vendorId,
          vehicleType: g.vehicleType,
          vehicleCategory: g.vehicleCategory,
          paxCount: num(q.paxCount, num(g.paxCapacity)),
          luggageCount: num(q.luggageCount, num(g.luggageCapacity)),
          totalFare: total,
          totalTax: num(fb.totalTax),
          journeyInfo: d.journeyInfo,
          routeDetails: d.routeDetails,
        },
      });
    }
  }
  return out;
}

const when = (date: string, time: string) => `${date} ${time}`;

export async function quoteRequest(q: CabSearch) {
  const origin = await resolve(q.from, q.fromId);
  // Local (hourly) trips have no drop point; TripJack still expects a destination, so use the pickup.
  const destination = q.tripType === "HOURLY" || !q.to ? origin : await resolve(q.to, q.toId);
  const round = q.tripType === "ROUND";
  return {
    pickupDate: when(q.date, q.time),
    ...(round && q.returnDate ? { returnDate: when(q.returnDate, q.returnTime || q.time) } : {}),
    origin,
    destination,
    journeyType: JOURNEY[q.tripType],
    tripType: round ? "roundtrip" : "oneway",
    ...(q.tripType === "HOURLY" && q.hours ? { durationInMinutes: q.hours * 60 } : {}),
    passengers: Math.min(10, Math.max(1, q.pax ?? 1)),
    quoteFilter: { paxCount: Math.min(10, Math.max(1, q.pax ?? 1)) },
  };
}

/* ---------------- Booking ---------------- */

interface TjBooking {
  id: string;
  status?: string;
  totalPrice?: number;
  paymentStatus?: string;
  trackingLink?: string;
}
interface TjBookingDetail {
  order?: { bookingId: string; status?: string; paymentStatus?: string; amount?: number; trackingLink?: string; rideStatus?: string };
}

// The TripJack wallet user that pays for cabs (and TripSafe policies); one account covers both.
// Agency email and phone default to Max Travel's own.
const agent = () => ({
  id: tripjackPayUserId(),
  email: process.env.TRIPJACK_CABS_AGENT_EMAIL?.trim() || BRAND.email,
  phone: process.env.TRIPJACK_CABS_AGENT_PHONE?.trim() || BRAND.phone,
});

function intlPhone(p: string) {
  const d = p.replace(/\D/g, "");
  if (d.length === 10) return `+91${d}`;
  return d.startsWith("+") ? d : `+${d}`;
}

const asNumberIfNumeric = (v: string | undefined) => (v && /^\d+$/.test(v) ? Number(v) : v);

async function details(bookingId: string): Promise<BookResult> {
  const list = await tjCabs<TjBookingDetail[]>("GET", `/cabs/v1/booking/details?bookingIds=${encodeURIComponent(bookingId)}`);
  const o = list?.[0]?.order;
  const paid = o?.status === "PAYMENT_SUCCESS" || o?.paymentStatus === "SUCCESS";
  if (o?.status && /CANCEL|FAIL/.test(o.status)) return { ok: false, supplierRef: bookingId, status: "FAILED", message: `The cab operator reports the booking as ${o.status.toLowerCase().replace(/_/g, " ")}` };
  return {
    ok: true,
    supplierRef: bookingId,
    status: paid ? "CONFIRMED" : "PENDING",
    confirmationNo: bookingId,
    message: paid ? undefined : "Your cab is being confirmed with the operator",
  };
}

export const tripjackCabs: CabProvider = {
  name: "TRIPJACK",
  places,
  async search(q) {
    const body = await quoteRequest(q);
    const d = await tjCabs<TjQuoteData>("POST", "/cabs/v2/quotes", body);
    const pax = q.pax ?? 1;
    const names = { pickup: body.origin.displayAddress, drop: q.to && q.tripType !== "HOURLY" ? body.destination.displayAddress : undefined };
    return sensible(mapQuotes(d).filter((c) => c.seats >= pax)).map((c) => ({ ...c, ...names }));
  },
  async book(req): Promise<BookResult> {
    const cab = (req.extra?.cab ?? null) as CabOption | null;
    const quote = cab?.quote as
      | { quotationId: string; quoteChildId: string; vendorId: number | string; vehicleType: string; vehicleCategory?: string; paxCount: number; luggageCount: number; totalFare: number; totalTax: number; journeyInfo: TjQuoteData["journeyInfo"]; routeDetails: TjQuoteData["routeDetails"] }
      | undefined;
    if (!quote) throw new SupplierError("This cab quote is missing its supplier reference. Please search again.", "QUOTE_MISSING");
    const a = agent();
    if (!a.id || !a.email || !a.phone) throw new SupplierError("TRIPJACK_PAY_USER_ID (your TripJack wallet user id) must be set to book cabs", "CONFIG");
    const lead = req.travellers[0];
    const flightNo = typeof req.extra?.flightNo === "string" ? req.extra.flightNo : undefined;
    const body = {
      journeyInfo: quote.journeyInfo,
      routeDetail: quote.routeDetails,
      addons: [],
      quotationInfo: {
        vehicleType: quote.vehicleType,
        vehicleCategory: quote.vehicleCategory,
        quoteId: quote.quotationId,
        childQuoteId: quote.quoteChildId,
        paxCount: quote.paxCount,
        luggageCount: quote.luggageCount,
        vendorId: quote.vendorId,
      },
      pricingInfo: {
        // TripJack's sample sends the pre-tax amount as netAmount and the all-in fare as grossAmount.
        netAmount: (quote.totalFare - quote.totalTax).toFixed(2),
        addonsPrice: "0.00",
        agentMarkup: 0,
        agentMarkupSplitup: { onwardJourneyMarkup: 0, returnJourneyMarkup: 0 },
        grossAmount: quote.totalFare.toFixed(2),
      },
      passengerDetail: {
        firstName: lead?.firstName ?? req.contact.name.split(" ")[0],
        lastName: lead?.lastName ?? (req.contact.name.split(" ").slice(1).join(" ") || "."),
        email: req.contact.email,
        phone: intlPhone(req.contact.phone),
        ...(flightNo ? { flightDetails: { number: flightNo.toUpperCase().replace(/\s+/g, "") } } : {}),
      },
      serviceRequest: typeof req.extra?.request === "string" ? req.extra.request : "",
      consent: "yes",
      agentEmail: a.email,
      agentPhone: a.phone,
      agentId: asNumberIfNumeric(a.id),
      vendorId: quote.vendorId,
    };
    const created = await tjCabs<TjBooking>("POST", "/cabs/v2/booking", body);
    if (!created?.id) throw new SupplierError("The cab booking wasn't created. Please try again.");
    const price = num(created.totalPrice, quote.totalFare);
    if (price > req.amount + 1) {
      console.warn(`[cabs] ${created.id}: fare changed from ₹${req.amount} to ₹${price}`); // supplier fares stay out of customer messages
      return { ok: false, supplierRef: created.id, status: "FAILED", message: "The cab operator changed the fare, so the cab wasn't booked." };
    }
    const waiting: BookResult = { ok: true, supplierRef: created.id, status: "PENDING", confirmationNo: created.id, message: "Your cab is being confirmed with the operator" };
    try {
      await tjCabs("POST", "/cabs/v1/payment/create", {
        amount: price,
        payUserId: String(a.id),
        paymentMedium: "WALLET",
        bookingId: created.id,
        opType: "DEBIT",
        product: "CAB",
        transactionType: "PAID_FOR_ORDER",
      });
    } catch (e) {
      // It may have been paid. Keep the operator's reference, so the booking can be checked again.
      if (isUncertain(e)) return { ...waiting, staffNote: `TripJack gave no clear answer when the cab was paid from the wallet (${(e as Error).message}).` };
      throw e;
    }
    try {
      return await details(created.id);
    } catch {
      // Payment went through; confirmation can be re-read later from the admin panel.
      return waiting;
    }
  },
  status: details,
  async cancelQuote(supplierRef, ctx) {
    const q = await tjCabs<{ amendment?: { refundAmount?: number; amountPaid?: number; description?: string } }>(
      "GET",
      `/cabs/v1/amendment?bookingId=${encodeURIComponent(supplierRef)}&type=CANCELLATION`,
    );
    const paid = num(q?.amendment?.amountPaid, ctx.paid);
    const refund = Math.min(ctx.paid, num(q?.amendment?.refundAmount));
    return { refund, charges: Math.max(0, paid - refund), message: q?.amendment?.description };
  },
  async cancel(supplierRef) {
    const r = await tjCabs<{ amendStatus?: string; refundAmount?: number; amountPaid?: number; description?: string }>("POST", "/cabs/v1/amendment", {
      bookingId: supplierRef,
      amendmentType: "CANCELLATION",
    });
    const st = (r?.amendStatus || "SUCCESS").toUpperCase();
    if (/REJECT|FAIL/.test(st)) return { ok: false, message: r?.description || "The operator rejected the cancellation" };
    const refund = num(r?.refundAmount);
    const paid = num(r?.amountPaid);
    return { ok: true, pending: st !== "SUCCESS", refund, charges: paid ? Math.max(0, paid - refund) : undefined, message: r?.description };
  },
};
