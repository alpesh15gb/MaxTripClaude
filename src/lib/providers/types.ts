// Normalised domain types shared by every supplier adapter (TripJack, mock, future providers).
// UI and booking logic only ever see these shapes, never raw supplier payloads.

export type Product = "FLIGHT" | "HOTEL" | "CAB" | "INSURANCE";
export type Cabin = "ECONOMY" | "PREMIUM_ECONOMY" | "BUSINESS" | "FIRST";
export const CABIN_LABEL: Record<Cabin, string> = {
  ECONOMY: "Economy",
  PREMIUM_ECONOMY: "Premium Economy",
  BUSINESS: "Business",
  FIRST: "First",
};
export const CABIN_RANK: Record<Cabin, number> = { ECONOMY: 0, PREMIUM_ECONOMY: 1, BUSINESS: 2, FIRST: 3 };

export interface Pax {
  adults: number;
  children: number;
  infants: number;
}

/* ---------------- Flights ---------------- */

export interface FlightSearch {
  from: string; // IATA
  to: string; // IATA
  date: string; // YYYY-MM-DD
  returnDate?: string;
  pax: Pax;
  cabin: Cabin;
  directOnly?: boolean;
  /** Multi-city: 2 to 6 flights in order. `from`, `to` and `date` are the first one's, and there is no `returnDate`. */
  legs?: FlightLegQuery[];
}

export interface FlightLegQuery {
  from: string;
  to: string;
  date: string;
}

export const MAX_FLIGHT_LEGS = 6;

/** Every flight a search asks for, in order: one way, there and back, or each city pair of a multi-city trip. */
export const searchLegs = (q: Pick<FlightSearch, "from" | "to" | "date" | "returnDate" | "legs">): FlightLegQuery[] =>
  q.legs ?? [{ from: q.from, to: q.to, date: q.date }, ...(q.returnDate ? [{ from: q.to, to: q.from, date: q.returnDate }] : [])];

/** "DEL → BOM → GOI", naming a stop again only where the trip jumps to another airport or city. */
export const tripRoute = (legs: Pick<FlightLegQuery, "from" | "to">[], name: (code: string) => string = (code) => code) =>
  legs.map((l, i) => (i && legs[i - 1].to === l.from ? ` → ${name(l.to)}` : `${i ? ", " : ""}${name(l.from)} → ${name(l.to)}`)).join("");

export interface FlightSegment {
  id: string;
  airline: string; // IATA code
  airlineName: string;
  flightNo: string;
  from: string;
  fromCity: string;
  fromTerminal?: string;
  to: string;
  toCity: string;
  toTerminal?: string;
  /** Country of each airport (TripJack gives the ISO code, e.g. "IN"), when the supplier says. */
  fromCountry?: string;
  toCountry?: string;
  depart: string; // ISO local "2026-12-24T06:10"
  arrive: string;
  durationMin: number;
  aircraft?: string;
  layoverMin?: number; // layover after this segment
  techStops?: number; // landings on the way under the same flight number
  back?: boolean; // part of the return journey, in a round trip sold as one fare
  /** Multi-city: which flight of the trip this is part of, from 0. */
  leg?: number;
}

/** The sandbox marks its return flights by id, TripJack's are marked when they are read. */
export const isReturnSeg = (s: Pick<FlightSegment, "id" | "back">) => !!s.back || s.id.startsWith("R");

/** The segments grouped into the flights of the trip: one group per city pair of a multi-city trip, else the way out and the way back. */
export function tripWays<T extends Pick<FlightSegment, "id" | "back" | "leg">>(segments: T[]): T[][] {
  const multi = segments.some((s) => s.leg !== undefined);
  const ways: T[][] = [];
  for (const s of segments) (ways[multi ? (s.leg ?? 0) : isReturnSeg(s) ? 1 : 0] ??= []).push(s);
  return ways.filter(Boolean);
}

export interface FareOption {
  /** Supplier price id (TripJack totalPriceList[].id). Used for review/book. */
  id: string;
  fareType: string; // e.g. "Saver", "Flexi", "Corporate"
  cabin: Cabin;
  /** Net supplier fare for all passengers (base + taxes). */
  total: number;
  base: number;
  taxes: number;
  perAdult: number;
  refundable: boolean;
  cabinBaggage: string;
  checkinBaggage: string;
  seatsLeft?: number;
  mealIncluded?: boolean;
  changeFee?: number;
  cancelFee?: number;
  /** Set on a Special Return fare: its own code, and the codes of the fares it can be bought with the other way. */
  returnPair?: ReturnPair;
}

export interface ReturnPair {
  sri: string;
  msri: string[];
}

/** Whether the fares picked there and back can be bought together. A Special Return only goes with its partner. */
export const returnPairOk = (out?: ReturnPair, back?: ReturnPair) => (!out && !back) || (!!out && !!back && out.msri.includes(back.sri) && back.msri.includes(out.sri));

export interface FlightOption {
  id: string; // stable within a search result
  segments: FlightSegment[]; // an international round trip has both ways here, the return ones marked `back`
  stops: number; // for both ways, the higher of the two
  durationMin: number;
  fares: FareOption[]; // sorted cheapest first
  isLcc: boolean;
}

export interface FlightSearchResult {
  onward: FlightOption[];
  return: FlightOption[];
  /** Multi-city priced flight by flight (domestic trips): the choices for each. Empty `onward` then. */
  legs?: FlightOption[][];
  searchedAt: string;
}

export interface FlightReview {
  supplierRef: string; // TripJack bookingId (TJS…)
  priceId: string;
  option: FlightOption;
  fare: FareOption;
  /** Updated net total after supplier re-price. */
  total: number;
  priceChanged: boolean;
  oldTotal?: number;
  sessionSeconds: number;
  addons: {
    baggage: AddonItem[];
    meals: AddonItem[];
  };
  requires: { passport: boolean; dob: boolean; gst: boolean; emergencyContact?: boolean };
  /** The airline lets travellers pick seats on this fare (TripJack review `conditions.isa`). */
  seatSelection?: boolean;
}

/** One seat on a segment's seat map. Rows and columns are the seat's place on the cabin grid. */
export interface Seat {
  /** Code the supplier books with (TripJack `code`). */
  code: string;
  /** What the traveller sees, e.g. "12A". */
  seatNo: string;
  /** Grid position, 1-based: row from the front, column from the left. */
  row: number;
  col: number;
  /** Net price; 0 means free. */
  amount: number;
  booked: boolean;
  legroom: boolean;
  aisle: boolean;
}

/** Seat map for one flight segment. */
export interface SegmentSeatMap {
  segmentId: string;
  flightNo: string;
  from: string;
  to: string;
  aircraft?: string;
  /** Grid size: rows front to back, columns left to right. */
  rows: number;
  cols: number;
  seats: Seat[];
}

export interface AddonItem {
  code: string;
  label: string;
  amount: number;
  segmentId?: string;
}

/* ---------------- Hotels ---------------- */

export interface HotelSearch {
  city: string; // city code / id
  checkIn: string;
  checkOut: string;
  rooms: { adults: number; children: number; childAges?: number[] }[];
  stars?: number[];
  /** The guests' nationality as the supplier's country id, when it isn't India. */
  nationality?: string;
}

export interface HotelSummary {
  id: string;
  name: string;
  stars: number;
  rating: number; // guest rating /5
  reviews: number;
  area: string;
  city: string;
  address: string;
  lat?: number;
  lng?: number;
  image?: string; // real image url when supplier provides
  art: number; // index into illustration palette for sandbox
  amenities: string[];
  tags: string[]; // e.g. "Free cancellation", "Breakfast included"
  fromPrice: number; // net per night, cheapest option
  totalFrom: number; // net for the stay
  propertyType: string;
  /** "2:00 PM", when the supplier says. Kept with the booking so the guest sees it. */
  checkInTime?: string;
  checkOutTime?: string;
}

export interface RoomOption {
  id: string; // supplier option id
  roomName: string;
  meal: string; // "Room only", "Breakfast included"...
  bed: string;
  sizeSqft?: number;
  maxGuests: number;
  refundable: boolean;
  freeCancelUntil?: string;
  total: number; // net for whole stay, all rooms
  perNight: number;
  taxes: number;
  inclusions: string[];
  left?: number;
  /** Supplier room type ids for this option, used to find its photos. */
  roomIds?: string[];
  /** Photos of this room type (or the best match from the hotel's photos). */
  photos?: HotelPhoto[];
}

export interface HotelDetail extends HotelSummary {
  description: string;
  checkInTime: string;
  checkOutTime: string;
  policies: string[];
  rooms: RoomOption[];
  gallery: number[]; // illustration indexes in sandbox
  /** Every photo the supplier sends, hero first: a large image and a small one for thumbnails. */
  photos?: HotelPhoto[];
  /** The supplier's description split into sections, when it sends one in parts. */
  about?: HotelAbout;
}

export interface HotelPhoto {
  url: string;
  thumb: string;
  caption?: string;
}

export interface HotelAbout {
  headline?: string;
  sections: { key: string; title: string; text: string }[];
  attractions: { name: string; distance: string }[];
  airports: { name: string; distance: string }[];
  airportNote?: string;
}

export interface HotelReview {
  supplierRef: string;
  hotel: HotelSummary;
  room: RoomOption;
  total: number;
  priceChanged: boolean;
  oldTotal?: number;
  cancellation: string;
  /** Cancellation charge slabs, as epoch ms windows (amount = what is kept if cancelled in that window). */
  penalties?: HotelPenalty[];
  /** The hotel needs each adult's PAN, or each guest's passport, to take the booking. */
  panRequired?: boolean;
  passportRequired?: boolean;
  /** The room can be held unpaid and confirmed later, until `holdUntil` (ISO time). */
  holdAllowed?: boolean;
  holdUntil?: string;
}

export interface HotelPenalty {
  from?: number;
  to?: number;
  amount: number;
}

/* ---------------- Cabs ---------------- */

/** AIRPORT = airport transfer, ONEWAY/ROUND = outstation, HOURLY = local (within the city). */
export type CabTripType = "AIRPORT" | "ONEWAY" | "ROUND" | "HOURLY";
export interface CabSearch {
  tripType: CabTripType;
  from: string;
  to?: string;
  /** Supplier place ids picked from the suggestion list (TripJack google-places ids). */
  fromId?: string;
  toId?: string;
  date: string;
  time: string; // HH:mm
  /** Round trips: date and time of the return pickup. */
  returnDate?: string;
  returnTime?: string;
  hours?: number;
  /** Passengers, 1 to 10. */
  pax?: number;
}
export interface CabPolicyRule {
  /** Refund applies when cancelled at least this many hours before pickup. */
  minHours: number;
  refundPercentage: number;
  description: string;
}
export interface CabOption {
  /** The supplier's own names for the pickup and drop this was priced for. */
  pickup?: string;
  drop?: string;
  /** Stable across searches (vehicle type, category and vendor), so a re-quote can find it again. */
  id: string;
  category: "HATCHBACK" | "SEDAN" | "SUV" | "PREMIUM" | "TEMPO";
  /** Supplier's own label, e.g. "Standard Sedan". */
  label?: string;
  model: string;
  seats: number;
  bags: number;
  fuel?: string;
  /** Net fare for the whole trip (both legs on a round trip). */
  total: number;
  taxes?: number;
  onwardFare?: number;
  returnFare?: number;
  distanceKm: number;
  durationMin: number;
  inclusions: string[];
  exclusions: string[];
  rating?: number;
  freeCancelHours: number;
  cancellation?: CabPolicyRule[];
  waitingTime?: string;
  meetAndGreet?: string;
  terms?: string[];
  vendor: string;
  image?: string;
  /** Supplier references needed to book this quote. Opaque to the UI. */
  quote?: Record<string, unknown>;
}

/* ---------------- Insurance ---------------- */

export interface InsuranceSearch {
  tripType: "DOMESTIC" | "INTERNATIONAL";
  destination: string;
  startDate: string;
  endDate: string;
  travellers: number;
  ages: number[];
}
export interface InsurancePlan {
  id: string;
  insurer: string;
  /** Product / programme name shown above the plan name, e.g. "TripSafe by MaxTravel". */
  product?: string;
  name: string;
  /** In INR unless sumInsuredLabel is set. */
  sumInsured: number;
  /** Display value when cover is in another currency, e.g. "$50,000". */
  sumInsuredLabel?: string;
  premium: number; // total for all travellers, net
  highlights: string[];
  covers: { label: string; amount: string; deductible?: string }[];
  /** Services included with the plan beyond the insurance covers. */
  extras?: string[];
  recommended?: boolean;
}

/* ---------------- Provider interfaces ---------------- */

export interface BookTraveller {
  title: string;
  firstName: string;
  lastName: string;
  type: "ADULT" | "CHILD" | "INFANT";
  dob?: string;
  gender?: string;
  passportNo?: string;
  passportExpiry?: string;
  passportIssue?: string;
  nationality?: string;
  pan?: string;
  baggage?: string;
  meal?: string;
  /** Every extra bag and meal with the flight segment it is for, at most one of each per segment. */
  bags?: { segmentId: string; code: string }[];
  meals?: { segmentId: string; code: string }[];
  /** Seats picked for this traveller, one per segment at most. */
  seats?: { segmentId: string; code: string }[];
}

export interface BookRequest {
  supplierRef: string;
  amount: number;
  travellers: BookTraveller[];
  contact: { email: string; phone: string; name: string };
  gst?: { number: string; name: string; email: string; phone: string; address: string };
  extra?: Record<string, unknown>;
}

export interface BookResult {
  ok: boolean;
  supplierRef: string;
  status: "CONFIRMED" | "PENDING" | "FAILED";
  pnr?: string;
  ticketNumbers?: string[];
  confirmationNo?: string;
  message?: string;
  /** For staff only: why a pending booking needs someone to look at it now. The desk is told straight away. */
  staffNote?: string;
}

/** What cancelling would cost, before anything is submitted. Amounts are of the money paid to the supplier. */
export interface CancelQuote {
  /** Kept by the airline, hotel or operator (and the supplier). */
  charges: number;
  /** Returned by the supplier. */
  refund: number;
  message?: string;
}
/** Outcome of submitting a cancellation. pending: the supplier finishes it later (see cancelStatus). */
export interface CancelResult {
  ok: boolean;
  pending?: boolean;
  amendmentId?: string;
  charges?: number;
  refund?: number;
  message?: string;
}
export interface CancelStatus {
  state: "PENDING" | "DONE" | "REJECTED";
  charges?: number;
  refund?: number;
  message?: string;
}
/** What a provider may need to price a cancellation: the amount paid to it and the booking snapshot. */
export interface CancelContext {
  paid: number;
  itinerary?: unknown;
  travelDate?: Date | null;
}

/** Optional cancellation and status calls, shared by flights, hotels and cabs. */
export interface Amendable {
  cancelQuote?(supplierRef: string, ctx: CancelContext): Promise<CancelQuote>;
  cancel?(supplierRef: string, ctx?: CancelContext): Promise<CancelResult>;
  /** Progress of a cancellation that was accepted but not finished. */
  cancelStatus?(supplierRef: string, amendmentId?: string): Promise<CancelStatus>;
  /** Re-reads a booking from the supplier (used when confirmation was still pending or a reply was lost). */
  status?(supplierRef: string): Promise<BookResult>;
}

/** One line of an airline's fare rules: what cancelling or changing costs in a time window. */
export interface FareRuleItem {
  kind: "CANCELLATION" | "DATE_CHANGE" | "NO_SHOW";
  /** e.g. "More than 72 hours before departure"; empty for a single rule. */
  window?: string;
  /** Airline fee per passenger. */
  amount?: number;
  /** Booking partner's own fee on top, per passenger. */
  fee?: number;
  /** The airline's wording, when it gives one. */
  text?: string;
}
export interface FareRules {
  routes: { route: string; items: FareRuleItem[] }[];
  note?: string;
}

export interface FlightProvider extends Amendable {
  name: string;
  search(q: FlightSearch): Promise<FlightSearchResult>;
  review(priceIds: string[], q?: FlightSearch): Promise<FlightReview>;
  book(r: BookRequest): Promise<BookResult>;
  /** Seat maps for a reviewed itinerary (keyed by the review's supplierRef). Empty when the airline offers none. */
  seatMap?(supplierRef: string, option: FlightOption): Promise<SegmentSeatMap[]>;
  /** The airline's cancellation and date change rules for a fare (before or after review). */
  fareRules?(priceId: string, ctx: { reviewRef?: string; fare?: FareOption; route?: string }): Promise<FareRules>;
}
export interface HotelProvider extends Amendable {
  name: string;
  search(q: HotelSearch): Promise<HotelSummary[]>;
  detail(id: string, q: HotelSearch): Promise<HotelDetail | null>;
  review(hotelId: string, optionId: string, q: HotelSearch): Promise<HotelReview>;
  /** True when this hotel is one of those listed for the city. */
  inCity(hotelId: string, city: string): Promise<boolean>;
  /** With `extra.held`, confirms a room that `hold` has kept. */
  book(r: BookRequest): Promise<BookResult>;
  /** Keeps the room in the guests' names without paying yet. */
  hold?(r: BookRequest): Promise<BookResult>;
}
export interface PlaceSuggestion {
  id: string;
  label: string;
}
export interface CabProvider extends Amendable {
  name: string;
  search(q: CabSearch): Promise<CabOption[]>;
  book(r: BookRequest): Promise<BookResult>;
  /** Address autocomplete for pickup and drop. */
  places?(query: string): Promise<PlaceSuggestion[]>;
}
export interface InsuranceProvider {
  name: string;
  quote(q: InsuranceSearch): Promise<InsurancePlan[]>;
  book(r: BookRequest): Promise<BookResult>;
}

export class SupplierError extends Error {
  /** httpStatus: the supplier's HTTP answer, when there was one. */
  constructor(message: string, public code = "SUPPLIER_ERROR", public details?: unknown, public httpStatus?: number, private raw = false) {
    super(message);
  }

  /** The supplier's own words, for staff and the server log. Shoppers read forShopper instead. */
  static said(message: string, code: string, details?: unknown, httpStatus?: number) {
    return new SupplierError(message, code, details, httpStatus, true);
  }

  /** What a shopper may read: messages we wrote ourselves, and a plain sentence in place of anything technical. */
  get forShopper() {
    return this.raw || this.code === "CONFIG" || this.code === "NETWORK" ? NOT_NOW : this.message;
  }
}
const NOT_NOW = "We couldn't complete this with our booking partner just now. Please search again, or call us and we'll help.";

/** The other booking TripJack names when it refuses one as a duplicate ("This is a duplicate booking of TJS1031..."). */
export const duplicateOf = (message: string | null | undefined) => (/duplicate/i.test(message ?? "") ? (message!.match(/\bTJ[A-Z]*\d{6,}\b/i)?.[0].toUpperCase() ?? null) : null);

/**
 * True when a supplier call failed in a way that says nothing about the booking itself (a timeout,
 * a dropped connection, an unreadable answer or any server error, whatever code it carries). The booking may well have gone through, so the caller
 * should ask the supplier for its status instead of treating it as failed.
 */
export function isUncertain(e: unknown) {
  if (!(e instanceof SupplierError)) return false;
  return ["TIMEOUT", "NETWORK", "UNREADABLE"].includes(e.code) || (e.httpStatus ?? 0) >= 500 || /^HTTP_5\d\d$/.test(e.code);
}
