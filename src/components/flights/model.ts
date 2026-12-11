// View models for the flight results UI. Built on the server with SELL prices only:
// supplier net fares never reach the browser.
import type { FareOption, FlightOption, FlightSegment } from "@/lib/providers/types";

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

export interface VFlight {
  id: string;
  segments: FlightSegment[];
  stops: number;
  durationMin: number;
  airline: string;
  airlineName: string;
  mixedCarriers: boolean;
  depart: string;
  arrive: string;
  dayDiff: number;
  isLcc: boolean;
  fares: VFare[]; // cheapest first
  price: number; // cheapest sell price
}

export function dayDiff(depart: string, arrive: string) {
  const a = Date.UTC(+depart.slice(0, 4), +depart.slice(5, 7) - 1, +depart.slice(8, 10));
  const b = Date.UTC(+arrive.slice(0, 4), +arrive.slice(5, 7) - 1, +arrive.slice(8, 10));
  return Math.round((b - a) / 86400000);
}

export function toView(o: FlightOption, sell: (f: FareOption) => number): VFlight {
  const first = o.segments[0];
  const last = o.segments[o.segments.length - 1];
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
    segments: o.segments,
    stops: o.stops,
    durationMin: o.durationMin,
    airline: first.airline,
    airlineName: first.airlineName,
    mixedCarriers: o.segments.some((s) => s.airline !== first.airline),
    depart: first.depart,
    arrive: last.arrive,
    dayDiff: dayDiff(first.depart, last.arrive),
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
