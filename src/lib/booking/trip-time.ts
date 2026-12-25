// When a saved trip starts, as a moment in time. Pure, so both paying and cancelling can use it.
import { utcOffset } from "@/lib/airports";
import { safeJson, toDay } from "@/lib/format";

interface Saved {
  search?: { checkIn?: string; date?: string; time?: string };
  option?: { segments?: { from: string; depart: string }[] };
}

/** Flights leave on the departure airport's clock; stays (from noon on the check-in day) and rides are on Indian time. NaN when unknown. */
export function startsAt(b: { product: string; itinerary?: string }) {
  const it = safeJson<Saved | null>(b.itinerary ?? null, null);
  const q = it?.search;
  if (b.product === "FLIGHT") {
    const s = it?.option?.segments?.[0];
    return s?.depart ? Date.parse(`${s.depart.slice(0, 16)}:00Z`) - utcOffset(s.from, s.depart.slice(0, 10)) * 3600_000 : NaN;
  }
  const at = b.product === "HOTEL" && q?.checkIn ? `${q.checkIn}T12:00:00+05:30` : b.product === "CAB" && q?.date ? `${q.date}T${q.time ?? "00:00"}:00+05:30` : "";
  return at ? Date.parse(at) : NaN;
}

/** Why a trip can't be sold any more because of its date, or null. A stay can be bought until the end of its check-in day. */
export function tooLate(b: { product: string; itinerary?: string }): string | null {
  if (b.product === "HOTEL") {
    const day = safeJson<Saved | null>(b.itinerary ?? null, null)?.search?.checkIn;
    return day && day < toDay(new Date()) ? "The check-in date of this stay has passed. Please search again with new dates." : null;
  }
  if (!(startsAt(b) <= Date.now())) return null;
  return b.product === "FLIGHT" ? "This flight has already left. Please search again for another one." : b.product === "CAB" ? "The pickup time of this ride has passed. Please search again with a new time." : null;
}
