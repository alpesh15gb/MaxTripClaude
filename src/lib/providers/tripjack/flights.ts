import { tj } from "./client";
import { airportOf } from "@/lib/airports";
import { joinPnrs } from "@/lib/booking/ticket";
import { AIRLINE_BY_CODE, isDomestic } from "../mock/data";
import type {
  AddonItem,
  BookRequest,
  BookResult,
  Cabin,
  FareOption,
  FlightLegQuery,
  FlightOption,
  FlightProvider,
  FlightReview,
  FlightSearch,
  FlightSegment,
  Seat,
  SegmentSeatMap,
} from "../types";
import { duplicateOf, isUncertain, MAX_FLIGHT_LEGS, searchLegs, SupplierError, tripWays } from "../types";
import { parseFareRules } from "./fare-rules";

const CABIN_RANK: Record<Cabin, number> = { ECONOMY: 0, PREMIUM_ECONOMY: 1, BUSINESS: 2, FIRST: 3 };

/* ---- Raw TripJack shapes (subset we use) ---- */
interface TjSeg {
  id: string;
  fD: { aI: { code: string; name: string; isLcc?: boolean }; fN: string; eT?: string };
  da: { code: string; city?: string; terminal?: string; country?: string; countryCode?: string };
  aa: { code: string; city?: string; terminal?: string; country?: string; countryCode?: string };
  dt: string;
  at: string;
  duration: number;
  stops?: number;
  isRs?: boolean; // part of the return journey
  cT?: number; // connecting time (layover) in minutes
  ssrInfo?: { BAGGAGE?: { code: string; amount: number; desc: string }[]; MEAL?: { code: string; amount: number; desc: string }[] };
}
interface TjFareDetail {
  fC: { BF: number; TAF: number; TF: number; NF?: number };
  sR?: number;
  bI?: { iB?: string; cB?: string };
  rT?: number; // 0 non-refundable, 1 refundable, 2 partial
  cc?: string;
  mI?: boolean;
}
interface TjPrice {
  id: string;
  fareIdentifier: string;
  /** Special Return: this fare's code and the codes it pairs with. */
  sri?: string;
  msri?: string[];
  fd: { ADULT?: TjFareDetail; CHILD?: TjFareDetail; INFANT?: TjFareDetail };
}
interface TjTrip {
  sI: TjSeg[];
  totalPriceList: TjPrice[];
}

const FARE_LABEL: Record<string, string> = {
  PUBLISHED: "Published",
  SME: "SME",
  CORPORATE: "Corporate",
  FLEXI: "Flexi",
  SALE: "Sale",
  SPECIAL_RETURN: "Special Return",
  STUDENT: "Student",
  SENIOR_CITIZEN: "Senior Citizen",
};

interface TjSeatMap {
  sData?: { row?: number; column?: number };
  sInfo?: {
    seatNo?: string;
    code?: string;
    amount?: number;
    isBooked?: boolean;
    isLegroom?: boolean;
    isAisle?: boolean;
    seatPosition?: { row?: number; column?: number };
  }[];
}

/** Seat "12C" → row 12, letter C (the 3rd letter, skipping I as airlines do). */
const LETTERS = "ABCDEFGHJKLMNOPQRSTUVWXYZ";
function seatParts(no: string) {
  const m = /^(\d+)\s*([A-Z])$/i.exec(no.trim());
  return m ? { row: Number(m[1]), col: LETTERS.indexOf(m[2].toUpperCase()) + 1 } : null;
}

export function mapSeatMap(s: FlightSegment, m: TjSeatMap): SegmentSeatMap {
  const seats: Seat[] = (m.sInfo ?? [])
    .map((x) => {
      const seatNo = String(x.seatNo ?? x.code ?? "").trim();
      const parts = seatParts(seatNo);
      const row = x.seatPosition?.row ?? parts?.row;
      const col = x.seatPosition?.column ?? parts?.col;
      if (!seatNo || !row || !col) return null;
      return {
        code: String(x.code ?? seatNo),
        seatNo,
        row,
        col,
        amount: Math.max(0, Math.round(Number(x.amount) || 0)),
        booked: !!x.isBooked,
        legroom: !!x.isLegroom,
        aisle: !!x.isAisle,
      } satisfies Seat;
    })
    .filter((x): x is Seat => !!x);
  return {
    segmentId: s.id,
    flightNo: s.flightNo,
    from: s.from,
    to: s.to,
    aircraft: s.aircraft,
    rows: Math.max(m.sData?.row ?? 0, ...seats.map((x) => x.row)),
    cols: Math.max(m.sData?.column ?? 0, ...seats.map((x) => x.col)),
    seats,
  };
}

function mapSeg(s: TjSeg): FlightSegment {
  return {
    id: s.id,
    airline: s.fD.aI.code,
    airlineName: s.fD.aI.name || AIRLINE_BY_CODE[s.fD.aI.code]?.name || s.fD.aI.code,
    flightNo: `${s.fD.aI.code} ${s.fD.fN}`,
    from: s.da.code,
    fromCity: s.da.city || airportOf(s.da.code)?.city || s.da.code,
    fromTerminal: s.da.terminal,
    to: s.aa.code,
    toCity: s.aa.city || airportOf(s.aa.code)?.city || s.aa.code,
    toTerminal: s.aa.terminal,
    fromCountry: s.da.countryCode || s.da.country,
    toCountry: s.aa.countryCode || s.aa.country,
    depart: s.dt.slice(0, 16),
    arrive: s.at.slice(0, 16),
    durationMin: s.duration,
    aircraft: s.fD.eT,
    layoverMin: s.cT,
    techStops: s.stops || undefined,
  };
}

function paxTotal(p: TjPrice, q: FlightSearch) {
  const t = (d?: TjFareDetail) => d?.fC?.TF ?? 0;
  const b = (d?: TjFareDetail) => d?.fC?.BF ?? 0;
  return {
    total: t(p.fd.ADULT) * q.pax.adults + t(p.fd.CHILD) * q.pax.children + t(p.fd.INFANT) * q.pax.infants,
    base: b(p.fd.ADULT) * q.pax.adults + b(p.fd.CHILD) * q.pax.children + b(p.fd.INFANT) * q.pax.infants,
  };
}

function mapFare(p: TjPrice, q: FlightSearch): FareOption {
  const a = p.fd.ADULT;
  const { total, base } = paxTotal(p, q);
  return {
    id: p.id,
    ...(p.fareIdentifier === "SPECIAL_RETURN" && p.sri ? { returnPair: { sri: p.sri, msri: p.msri ?? [] } } : {}),
    fareType: FARE_LABEL[p.fareIdentifier] || p.fareIdentifier?.replace(/_/g, " ") || "Fare",
    cabin: (a?.cc as Cabin) || q.cabin,
    total,
    base,
    taxes: total - base,
    perAdult: a?.fC?.TF ?? total,
    refundable: (a?.rT ?? 0) > 0,
    cabinBaggage: tidyBaggage(a?.bI?.cB) || "7 kg",
    checkinBaggage: tidyBaggage(a?.bI?.iB) || "As per airline",
    seatsLeft: a?.sR,
    mealIncluded: a?.mI,
  };
}

/** Where the return journey starts in a trip that holds both ways, or -1. */
function returnStart(sI: TjSeg[], q: FlightSearch) {
  const marked = sI.findIndex((s, i) => i > 0 && !!s.isRs && !sI[i - 1].isRs);
  if (marked > 0 || !q.returnDate) return marked;
  return sI.findIndex((s, i) => i > 0 && s.da.code === q.to && sI[i - 1].aa.code === q.to && s.dt.slice(0, 10) === q.returnDate);
}

/**
 * Which flight of a multi-city trip each segment belongs to: the next one starts where the one before
 * reaches its city and this leaves the next city pair's airport on its date.
 */
function legNumbers(sI: TjSeg[], legs: FlightLegQuery[]) {
  let at = 0;
  return sI.map((s, i) => {
    const next = legs[at + 1];
    if (i > 0 && next && sI[i - 1].aa.code === legs[at].to && s.da.code === next.from && s.dt.slice(0, 10) === next.date) at++;
    return at;
  });
}

function mapTrip(t: TjTrip, q: FlightSearch, idx: number, dir: string, leg?: number): FlightOption {
  const back = q.legs ? -1 : returnStart(t.sI, q);
  // `leg` is set for one flight of a multi-city trip listed on its own; a fare for the whole trip is split here.
  const legOf = leg !== undefined ? t.sI.map(() => leg) : q.legs ? legNumbers(t.sI, q.legs) : null;
  const segments = t.sI.map((s, i): FlightSegment => {
    const seg = mapSeg(s);
    // The stay at a destination is not a layover.
    if (legOf) return { ...seg, leg: legOf[i], layoverMin: legOf[i + 1] !== legOf[i] ? undefined : seg.layoverMin };
    if (back < 0) return seg;
    return { ...seg, layoverMin: i === back - 1 ? undefined : seg.layoverMin, back: i >= back || undefined };
  });
  const stopsIn = (list: FlightSegment[]) => Math.max(0, list.length - 1) + list.reduce((a, s) => a + (s.techStops ?? 0), 0);
  return {
    id: `${dir}${idx}`,
    segments,
    stops: Math.max(0, ...tripWays(segments).map(stopsIn)),
    durationMin: segments.reduce((a, s) => a + s.durationMin + (s.layoverMin ?? 0), 0),
    isLcc: !!t.sI[0]?.fD.aI.isLcc,
    fares: (t.totalPriceList ?? []).map((p) => mapFare(p, q)).filter((f) => f.total > 0).sort((x, y) => x.total - y.total),
  };
}

/** The separately priced flights of a multi-city trip as one itinerary. */
const joinFlights = (parts: FlightOption[]): FlightOption => ({
  ...parts[0],
  segments: parts.flatMap((p) => p.segments),
  stops: Math.max(...parts.map((p) => p.stops)),
  durationMin: parts.reduce((a, p) => a + p.durationMin, 0),
});

/**
 * TripJack lists one flight several times when more than one source sells it. Shoppers see it once, with
 * every different fare: of two fares alike in all they are told about, the cheaper one stays. Special
 * return fares are kept as they are, because each only goes with its own partner on the way back.
 */
export function mergeSameFlights(list: FlightOption[]): FlightOption[] {
  const byFlight = new Map<string, FlightOption>();
  for (const o of list) {
    const key = o.segments.map((s) => `${s.flightNo}@${s.from}${s.depart}-${s.to}${s.arrive}`).join(">");
    const first = byFlight.get(key);
    byFlight.set(key, first ? { ...first, fares: [...first.fares, ...o.fares] } : o);
  }
  return [...byFlight.values()].map((o) => {
    const seen = new Set<string>();
    const fares = [...o.fares]
      .sort((a, b) => a.total - b.total)
      .filter((f) => {
        if (/special return/i.test(f.fareType)) return true;
        const k = [f.fareType, f.cabin, f.cabinBaggage, f.checkinBaggage, f.refundable, !!f.mealIncluded].join("|");
        return !seen.has(k) && !!seen.add(k);
      });
    return { ...o, fares };
  });
}

/** "15Kilograms" and a bare "5" both mean kilos; "1 Piece" and anything else stays as sent. */
export function tidyBaggage(v: string | undefined) {
  const s = v?.trim();
  if (!s) return undefined;
  const m = /^(\d{1,2})\s*(kgs?|kilograms?|kilos?)?\.?$/i.exec(s);
  // One or two without a unit could be pieces.
  if (!m || (!m[2] && Number(m[1]) < 5)) return s;
  return `${m[1]} kg`;
}

export const tripjackFlights: FlightProvider = {
  name: "TRIPJACK",
  async search(q) {
    const routeInfos = searchLegs(q).map((l) => ({ fromCityOrAirport: { code: l.from }, toCityOrAirport: { code: l.to }, travelDate: l.date }));
    // Domestic multi-city answers with one list per flight, under "0", "1", and so on.
    type TripLists = { ONWARD?: TjTrip[]; RETURN?: TjTrip[]; COMBO?: TjTrip[] } & Record<string, TjTrip[] | undefined>;
    const res = await tj<{ searchResult: { tripInfos: TripLists } }>("/fms/v1/air-search-all", {
      searchQuery: {
        cabinClass: q.cabin,
        paxInfo: { ADULT: String(q.pax.adults), CHILD: String(q.pax.children), INFANT: String(q.pax.infants) },
        routeInfos,
        // isDirectFlight means "return only direct flights". Don't send isConnectingFlight with a normal
        // search: it looks like the same kind of limit, and would leave the non-stop flights out.
        searchModifiers: { isDirectFlight: !!q.directOnly },
      },
    });
    const ti = res.searchResult?.tripInfos ?? {};
    // International returns come back as COMBO (onward+return priced together, one price id for both).
    // TripJack also counts a flight that lands on the way as direct, so those are dropped here.
    // One flight without a usable fare must not break the search for all the others.
    const wanted = (o: FlightOption) => o.fares.length > 0 && (!q.directOnly || o.stops === 0);
    const cheapestFirst = (list: FlightOption[]) => mergeSameFlights(list).sort((a, b) => a.fares[0].total - b.fares[0].total);
    if (q.legs) {
      const legs = q.legs.map((l, i) => {
        const one: FlightSearch = { ...q, ...l, legs: undefined };
        return cheapestFirst((ti[String(i)] ?? []).map((t, n) => mapTrip(t, one, n, `L${i}-`, i)).filter(wanted));
      });
      // One list per flight, or (international) fares that cover the whole trip.
      const separate = legs.every((l) => l.length > 0);
      const combo = separate
        ? []
        : (ti.COMBO ?? []).map((t, i) => mapTrip(t, q, i, "O")).filter((o) => wanted(o) && tripWays(o.segments).length === q.legs!.length);
      return { onward: cheapestFirst(combo), return: [], ...(separate ? { legs } : {}), searchedAt: new Date().toISOString() };
    }
    const separate = !!ti.ONWARD?.length && (!q.returnDate || !!ti.RETURN?.length);
    const onward = separate
      ? ti.ONWARD!.map((t, i) => mapTrip(t, q, i, "O")).filter(wanted)
      : (ti.COMBO ?? []).map((t, i) => mapTrip(t, q, i, "O")).filter((o) => wanted(o) && (!q.returnDate || o.segments.some((s) => s.back)));
    const ret = separate ? (ti.RETURN ?? []).map((t, i) => mapTrip(t, q, i, "R")).filter(wanted) : [];
    return { onward: cheapestFirst(onward), return: mergeSameFlights(ret), searchedAt: new Date().toISOString() };
  },

  async review(priceIds, q) {
    const res = await tj<{
      bookingId: string;
      tripInfos: TjTrip[];
      totalPriceInfo: { totalFareDetail: { fC: { TF: number; BF: number; TAF: number } } };
      alerts?: { type: string; oldFare?: number; newFare?: number }[];
      searchQuery?: { paxInfo?: Record<string, number | string> };
      conditions?: { st?: number; isa?: boolean; iecr?: boolean; pcs?: { pm?: boolean }; dob?: { adobr?: boolean }; gst?: { gstappl?: boolean; igm?: boolean } };
    }>("/fms/v1/review", { priceIds });
    // When TripJack says who the fare was priced for, it has to be the party being booked.
    const priced = res.searchQuery?.paxInfo;
    if (priced && q) {
      const same = ([["ADULT", q.pax.adults], ["CHILD", q.pax.children], ["INFANT", q.pax.infants]] as const).every(([k, n]) => Number(priced[k] ?? 0) === n);
      if (!same) throw new SupplierError("This fare was priced for different travellers. Please search again.", "PAX_MISMATCH");
    }
    const segs = res.tripInfos.flatMap((t) => t.sI);
    const fq: FlightSearch = q ?? { from: segs[0].da.code, to: segs[segs.length - 1].aa.code, date: segs[0].dt.slice(0, 10), pax: { adults: 1, children: 0, infants: 0 }, cabin: "ECONOMY" };
    // A multi-city review lists one trip per flight picked; otherwise one fare covers them all.
    const option =
      fq.legs && res.tripInfos.length === fq.legs.length
        ? joinFlights(res.tripInfos.map((t, i) => mapTrip(t, fq, 0, "O", i)))
        : mapTrip({ sI: segs, totalPriceList: res.tripInfos[0].totalPriceList }, fq, 0, "O");
    if (!option.fares.length) throw new SupplierError("This fare is no longer available. Please search again.", "FARE_GONE");
    // Every part of the trip counts for the cabin, not only the first: company rules go by the highest.
    const cabins = res.tripInfos.map((t) => mapTrip(t, fq, 0, "O").fares[0]?.cabin).filter(Boolean);
    const cabin = cabins.reduce((a, c) => (CABIN_RANK[c] > CABIN_RANK[a] ? c : a), option.fares[0].cabin);
    const fC = res.totalPriceInfo.totalFareDetail.fC;
    const alert = res.alerts?.find((a) => a.type === "FAREALERT");
    const ssr = (k: "BAGGAGE" | "MEAL"): AddonItem[] =>
      segs.flatMap((s) => (s.ssrInfo?.[k] ?? []).map((x) => ({ code: x.code, label: x.desc, amount: x.amount, segmentId: s.id })));
    const fare: FareOption = { ...option.fares[0], cabin, total: fC.TF, base: fC.BF, taxes: fC.TAF };
    const review: FlightReview = {
      supplierRef: res.bookingId,
      priceId: priceIds.join(","),
      option,
      fare,
      total: fC.TF,
      priceChanged: !!alert,
      oldTotal: alert?.oldFare,
      sessionSeconds: res.conditions?.st ?? 900,
      addons: { baggage: ssr("BAGGAGE"), meals: ssr("MEAL") },
      requires: {
        passport: !!res.conditions?.pcs?.pm || searchLegs(fq).some((l) => !isDomestic(l.from, l.to)),
        dob: !!res.conditions?.dob?.adobr,
        gst: !!res.conditions?.gst?.igm,
        ...(res.conditions?.iecr ? { emergencyContact: true } : {}),
      },
      seatSelection: !!res.conditions?.isa,
    };
    return review;
  },

  async book(r: BookRequest): Promise<BookResult> {
    try {
      await tj("/oms/v1/air/book", {
        bookingId: r.supplierRef,
        paymentInfos: [{ amount: r.amount }],
        travellerInfo: r.travellers.map((t) => ({
          // The checkout calls a girl "Miss"; TripJack's flights only take "Ms" or "Master" for a child or infant.
          ti: t.title === "Miss" ? "Ms" : t.title,
          fN: t.firstName,
          lN: t.lastName,
          pt: t.type,
          dob: t.dob,
          pNum: t.passportNo,
          eD: t.passportExpiry,
          pid: t.passportIssue,
          pNat: t.nationality,
          pan: t.pan,
          ssrBaggageInfos: extrasOf(t.bags, t.baggage, r),
          ssrMealInfos: extrasOf(t.meals, t.meal, r),
          ssrSeatInfos: t.seats?.length ? t.seats.map((x) => ({ key: x.segmentId, code: x.code })) : undefined,
        })),
        gstInfo: r.gst ? { gstNumber: r.gst.number, registeredName: r.gst.name, email: r.gst.email, mobile: r.gst.phone, address: r.gst.address } : undefined,
        deliveryInfo: { emails: [r.contact.email], contacts: [r.contact.phone] },
        // Some fares ask for a person to call in an emergency. The booker stands in when none was given.
        ...(r.extra?.emergencyContact ? { contactInfo: { emails: [r.contact.email], contacts: [r.contact.phone], ecn: r.contact.name } } : {}),
      });
    } catch (e) {
      // A slow or dropped answer doesn't mean the booking failed: TripJack may have taken it. Ask for
      // its status below instead of refunding a ticket that may exist.
      // The same goes for "duplicate of" this very booking: TripJack already has it.
      if (!isUncertain(e) && duplicateOf((e as Error).message) !== r.supplierRef.toUpperCase()) throw e;
    }
    // Ticketing can be asynchronous: poll booking-details for PNR/ticket numbers.
    for (let i = 0; i < 6; i++) {
      const res = await flightStatus(r.supplierRef).catch(() => null);
      if (res && res.status !== "PENDING") return res;
      await new Promise((ok) => setTimeout(ok, 2500));
    }
    return { ok: true, supplierRef: r.supplierRef, status: "PENDING", message: "Ticketing in progress" };
  },

  status: (supplierRef) => flightStatus(supplierRef),

  async seatMap(supplierRef, option) {
    const res = await tj<{ tripSeatMap?: { tripSeat?: Record<string, TjSeatMap> } }>("/fms/v1/seat", { bookingId: supplierRef });
    const bySeg = res.tripSeatMap?.tripSeat ?? {};
    return option.segments.flatMap((s) => {
      const m = bySeg[s.id];
      return m?.sInfo?.length ? [mapSeatMap(s, m)] : [];
    });
  },

  async fareRules(priceId, ctx) {
    const body = ctx.reviewRef ? { id: ctx.reviewRef, flowType: "REVIEW" } : { id: priceId, flowType: "SEARCH" };
    return parseFareRules(await tj<unknown>("/fms/v1/farerule", body, 20000));
  },

  async cancelQuote(supplierRef, ctx) {
    const res = await tj<unknown>("/oms/v1/air/amendment/amendment-charges", { bookingId: supplierRef, type: "CANCELLATION", remarks: "Cancellation quote" });
    const pax = paxCounts(ctx.itinerary);
    const { refund, charges } = sumAmendment(res, pax);
    const r = Math.max(0, Math.min(ctx.paid, refund ?? (charges !== undefined ? ctx.paid - charges : 0)));
    return { refund: r, charges: Math.max(0, ctx.paid - r), message: refund === undefined && charges === undefined ? "The airline didn't return a refund amount, so none is assumed." : undefined };
  },

  async cancel(supplierRef) {
    const res = await tj<{ amendmentId?: string }>("/oms/v1/air/amendment/submit-amendment", { bookingId: supplierRef, type: "CANCELLATION", remarks: "Cancelled via MaxTravel" });
    if (!res.amendmentId) throw new SupplierError("Cancellation was not accepted");
    return { ok: true, pending: true, amendmentId: res.amendmentId, message: `Cancellation ${res.amendmentId} sent to the airline` };
  },

  async cancelStatus(_supplierRef, amendmentId) {
    if (!amendmentId) return { state: "PENDING" as const };
    const d = await tj<{ amendmentStatus?: string; refundableAmount?: number; amendmentCharges?: number; remarks?: string }>(
      "/oms/v1/air/amendment/amendment-details",
      { amendmentId },
    );
    const st = (d.amendmentStatus || "").toUpperCase();
    if (st === "SUCCESS") return { state: "DONE" as const, refund: num(d.refundableAmount), charges: num(d.amendmentCharges) };
    if (st === "REJECTED") return { state: "REJECTED" as const, message: d.remarks || "The airline rejected the cancellation" };
    return { state: "PENDING" as const, message: st ? `Airline status: ${st.toLowerCase()}` : undefined };
  },
};

/** Bags or meals with the flight each one is for. Bookings saved before that was kept have one, on the first flight. */
const extrasOf = (list: { segmentId: string; code: string }[] | undefined, first: string | undefined, r: BookRequest) =>
  list?.length ? list.map((x) => ({ key: x.segmentId, code: x.code })) : first ? [{ key: (r.extra?.firstSegmentId as string) ?? "", code: first }] : undefined;

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : undefined);

async function flightStatus(supplierRef: string): Promise<BookResult> {
  const d = await tj<{
    order: { status: string };
    itemInfos?: { AIR?: { travellerInfos?: { pnrDetails?: Record<string, string>; ticketNumberDetails?: Record<string, string> }[] } };
  }>("/oms/v1/booking-details", { bookingId: supplierRef, requirePaxPricing: false });
  const st = d.order?.status;
  const tis = d.itemInfos?.AIR?.travellerInfos ?? [];
  // Both come per route. Two airlines on one trip can mean two PNRs, and each traveller gets one ticket entry.
  const pnr = joinPnrs(tis[0]?.pnrDetails);
  const tickets = tis.map((t) => [...new Set(Object.values(t.ticketNumberDetails ?? {}))].join(" / ")).filter(Boolean);
  if (st === "SUCCESS") return { ok: true, supplierRef, status: "CONFIRMED", pnr, ticketNumbers: tickets };
  if (st === "FAILED" || st === "ABORTED" || st === "CANCELLED") return { ok: false, supplierRef, status: "FAILED", message: `Supplier status ${st}` };
  return { ok: true, supplierRef, status: "PENDING", message: "Ticketing in progress" };
}

type PaxCounts = { ADULT: number; CHILD: number; INFANT: number };

function paxCounts(itinerary: unknown): PaxCounts {
  const p = (itinerary as { search?: { pax?: { adults?: number; children?: number; infants?: number } } } | undefined)?.search?.pax;
  return { ADULT: p?.adults ?? 1, CHILD: p?.children ?? 0, INFANT: p?.infants ?? 0 };
}

/**
 * Adds up TripJack's amendment-charges answer. Each trip lists, per passenger type, what the airline
 * keeps and refunds for one passenger, so the amounts are multiplied by how many of each type travel.
 * The field names are from the partner docs and still need checking against a live answer, so this
 * reads them defensively and returns undefined when nothing usable came back.
 */
export function sumAmendment(res: unknown, pax: PaxCounts) {
  let refund: number | undefined;
  let charges: number | undefined;
  const trips = (res as { trips?: { amendmentInfo?: Record<string, Record<string, unknown>> }[] })?.trips ?? [];
  for (const t of trips) {
    for (const [type, info] of Object.entries(t.amendmentInfo ?? {})) {
      const n = pax[type.toUpperCase() as keyof PaxCounts] ?? 0;
      if (!n || !info) continue;
      const r = num(info.refundAmount);
      const c = num(info.amendmentCharges);
      if (r !== undefined) refund = (refund ?? 0) + r * n;
      if (c !== undefined) charges = (charges ?? 0) + c * n;
    }
  }
  return { refund, charges };
}
