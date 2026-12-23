// View models for the flight results UI. Built on the server with SELL prices only:
// supplier net fares never reach the browser.
import { isReturnSeg, type FareOption, type FlightOption, type FlightSegment } from "@/lib/providers/types";

export interface VFare {
  id: string;
  fareType: string;
  price: number; // sell price for all travellers
  refundable: boolean;
  cabinBaggage: string;
  checkinBaggage: string;
  seatsLeft?: number;
  mealIncluded?: boolean;
  changeFee?: number;
  cancelFee?: number;
}

/** One way of a trip. */
export interface VLeg {
  segments: FlightSegment[];
  stops: number;
  durationMin: number;
  depart: string;
  arrive: string;
  dayDiff: number;
}

export interface VFlight extends VLeg {
  id: string;
  airline: string;
  airlineName: string;
  mixedCarriers: boolean;
  isLcc: boolean;
  /** The way back, when both ways are sold as one fare (international round trips). */
  back?: VLeg;
  fares: VFare[]; // cheapest first
  price: number; // cheapest sell price
}

export function dayDiff(depart: string, arrive: string) {
  const a = Date.UTC(+depart.slice(0, 4), +depart.slice(5, 7) - 1, +depart.slice(8, 10));
  const b = Date.UTC(+arrive.slice(0, 4), +arrive.slice(5, 7) - 1, +arrive.slice(8, 10));
  return Math.round((b - a) / 86400000);
}

function legOf(segments: FlightSegment[]): VLeg {
  const first = segments[0];
  const last = segments[segments.length - 1];
  return {
    segments,
    stops: segments.length - 1 + segments.reduce((a, s) => a + (s.techStops ?? 0), 0),
    durationMin: segments.reduce((a, s) => a + s.durationMin + (s.layoverMin ?? 0), 0),
    depart: first.depart,
    arrive: last.arrive,
    dayDiff: dayDiff(first.depart, last.arrive),
  };
}

/** For sorting and filtering: a fare for both ways counts both of them. */
export const mostStops = (f: VFlight) => Math.max(f.stops, f.back?.stops ?? 0);
export const totalMinutes = (f: VFlight) => f.durationMin + (f.back?.durationMin ?? 0);

export function toView(o: FlightOption, sell: (f: FareOption) => number): VFlight {
  const first = o.segments[0];
  const out = o.segments.filter((s) => !isReturnSeg(s));
  const back = o.segments.filter(isReturnSeg);
  const both = out.length > 0 && back.length > 0;
  const fares = o.fares
    .map<VFare>((f) => ({
      id: f.id,
      fareType: f.fareType,
      price: sell(f),
      refundable: f.refundable,
      cabinBaggage: f.cabinBaggage,
      checkinBaggage: f.checkinBaggage,
      seatsLeft: f.seatsLeft,
      mealIncluded: f.mealIncluded,
      changeFee: f.changeFee,
      cancelFee: f.cancelFee,
    }))
    .sort((a, b) => a.price - b.price);
  return {
    id: o.id,
    ...legOf(both ? out : o.segments),
    back: both ? legOf(back) : undefined,
    airline: first.airline,
    airlineName: first.airlineName,
    mixedCarriers: o.segments.some((s) => s.airline !== first.airline),
    isLcc: o.isLcc,
    fares,
    price: fares[0]?.price ?? 0,
  };
}

export const TIME_BUCKETS = [
  { key: "night", label: "Before 6 AM", from: 0, to: 6 },
  { key: "morning", label: "6 AM – 12 PM", from: 6, to: 12 },
  { key: "afternoon", label: "12 PM – 6 PM", from: 12, to: 18 },
  { key: "evening", label: "After 6 PM", from: 18, to: 24 },
] as const;
export type TimeBucket = (typeof TIME_BUCKETS)[number]["key"];

export function bucketOf(iso: string): TimeBucket {
  const h = Number(iso.slice(11, 13));
  return TIME_BUCKETS.find((b) => h >= b.from && h < b.to)?.key ?? "evening";
}

export const stopsLabel = (n: number) => (n === 0 ? "Non-stop" : n === 1 ? "1 stop" : `${n} stops`);
