import type {
  AddonItem,
  BookTraveller,
  CabOption,
  CabSearch,
  FareOption,
  FlightOption,
  FlightSearch,
  HotelSearch,
  HotelPenalty,
  HotelSummary,
  InsurancePlan,
  InsuranceSearch,
  RoomOption,
} from "@/lib/providers/types";

export type Itinerary =
  | {
      kind: "FLIGHT";
      search: FlightSearch;
      option: FlightOption;
      fare: FareOption;
      priceIds: string[];
      addons: { baggage: AddonItem[]; meals: AddonItem[] };
      requires: { passport: boolean; dob: boolean; gst: boolean; emergencyContact?: boolean };
      /** The airline lets travellers pick seats on this fare. */
      seatSelection?: boolean;
      priceChanged?: { from: number; to: number };
      /** The flights and price behind each price id, to find them again once the supplier forgets the id. */
      quoted?: { fareKey: string; net: number }[];
      /** When the supplier's hold on this fare (TripJack review session) runs out. */
      sessionExpiresAt?: string;
    }
  | { kind: "HOTEL"; search: HotelSearch; hotel: HotelSummary; room: RoomOption; cancellation: string; penalties?: HotelPenalty[]; nights: number; priceChanged?: { from: number; to: number }; panRequired?: boolean; passportRequired?: boolean; /** The room can be held unpaid until this time. */ holdAllowed?: boolean; holdUntil?: string; held?: HotelHold }
  | { kind: "CAB"; search: CabSearch; cab: CabOption; notes?: CabNotes }
  | { kind: "INSURANCE"; search: InsuranceSearch; plan: InsurancePlan };

/** What the checkout form gets in the browser (see customer-price.ts). */
export type CheckoutItinerary =
  | { kind: "FLIGHT"; refundable: boolean; addons: { baggage: AddonItem[]; meals: AddonItem[] }; /** Segment id to "HYD–DEL", for extras sold per flight. */ legs: Record<string, string>; requires: { passport: boolean; dob: boolean; gst: boolean }; seatSelection?: boolean }
  | { kind: "CAB"; tripType: CabSearch["tripType"]; notes?: CabNotes }
  | { kind: "HOTEL"; requires: { pan: boolean; passport: boolean } }
  | { kind: "INSURANCE" };

/** A room the supplier is keeping unpaid. Once released or past `until`, that reservation can't be used again. */
export interface HotelHold {
  at: string;
  until: string;
  released?: string;
}

/** Extra details a cab operator needs: flight number for airport pickups, and a special request. */
export interface CabNotes {
  flightNo?: string;
  request?: string;
}

export interface SelectedAddon {
  traveller: number;
  type: "baggage" | "meal" | "seat";
  code: string;
  label: string;
  amount: number;
  /** The flight segment it is for. Always set for seats, and for bags and meals the airline sells per segment. */
  segmentId?: string;
}

export type Traveller = BookTraveller & { employeeId?: string };

export interface CheckoutInput {
  travellers: Traveller[];
  contact: { name: string; email: string; phone: string };
  addons?: SelectedAddon[];
  gst?: { number: string; name: string; email: string; phone: string; address: string } | null;
  cab?: CabNotes;
  /** TripSafe cover added to a flight (plan id and the price the shopper saw), or null for none. */
  cover?: { planId: string; shownPrice?: number } | null;
}

export const STATUS_LABEL: Record<string, string> = {
  DRAFT: "Payment pending",
  PENDING_APPROVAL: "Awaiting approval",
  PENDING_PAYMENT: "Payment pending",
  PAYMENT_FAILED: "Payment failed",
  CONFIRMED: "Confirmed",
  FAILED: "Failed",
  CANCELLING: "Cancelling",
  CANCELLED: "Cancelled",
  REJECTED: "Rejected",
};
/** What the customer reads. A paid booking that waits for the hotel or airline isn't waiting for a payment. */
export const customerStatus = (b: { status: string; payments: { status: string }[] }) =>
  b.status === "PENDING_PAYMENT" && b.payments.some((p) => p.status === "SUCCESS") ? "Being confirmed" : STATUS_LABEL[b.status] ?? b.status;
export const STATUS_TONE: Record<string, "neutral" | "positive" | "negative" | "attention"> = {
  DRAFT: "neutral",
  PENDING_APPROVAL: "attention",
  PENDING_PAYMENT: "attention",
  PAYMENT_FAILED: "negative",
  CONFIRMED: "positive",
  FAILED: "negative",
  CANCELLING: "attention",
  CANCELLED: "neutral",
  REJECTED: "negative",
};
