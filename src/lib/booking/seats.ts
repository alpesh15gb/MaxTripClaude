import "server-only";
import { flights } from "@/lib/providers";
import type { FlightOption, Seat, SegmentSeatMap } from "@/lib/providers/types";
import type { SelectedAddon, Traveller } from "./types";

/**
 * Seat maps come from the supplier against the reviewed booking (TripJack /fms/v1/seat with the review's
 * bookingId). That is not a search, so it doesn't count toward look-to-book, but we still keep each answer
 * for a few minutes so opening checkout again, saving details and paying don't call the supplier each time.
 */
const TTL_MS = 5 * 60_000;
const CACHE = new Map<string, { at: number; maps: SegmentSeatMap[] }>();

export async function seatMapsFor(supplierRef: string, option: FlightOption, opts: { fresh?: boolean } = {}): Promise<SegmentSeatMap[]> {
  const hit = CACHE.get(supplierRef);
  if (hit && !opts.fresh && Date.now() - hit.at < TTL_MS) return hit.maps;
  const p = flights();
  const maps = p.seatMap ? await p.seatMap(supplierRef, option) : [];
  CACHE.set(supplierRef, { at: Date.now(), maps });
  if (CACHE.size > 500) for (const [k, v] of CACHE) if (Date.now() - v.at > TTL_MS) CACHE.delete(k);
  return maps;
}

/** For tests. */
export const clearSeatCache = () => CACHE.clear();

export const seatLabel = (m: SegmentSeatMap, s: Seat) => `Seat ${s.seatNo} · ${m.from}–${m.to}`;

export class SeatError extends Error {}

/**
 * Checks seat picks against the airline's map: the seat exists and is free, nobody else in the party has it,
 * infants sit on a lap, children aren't put in extra-legroom (exit) rows, and one seat per person per flight.
 * Prices always come from the map, never from the browser.
 */
export function checkSeats(travellers: Pick<Traveller, "type">[], picks: Pick<SelectedAddon, "traveller" | "code" | "segmentId">[], maps: SegmentSeatMap[]): SelectedAddon[] {
  const out: SelectedAddon[] = [];
  const taken = new Set<string>();
  const perPerson = new Set<string>();
  for (const p of picks) {
    const m = maps.find((x) => x.segmentId === p.segmentId);
    const seat = m?.seats.find((s) => s.code === p.code);
    if (!m || !seat) throw new SeatError(`Seat ${p.code} isn't on this flight's seat map any more. Please pick another seat.`);
    const t = travellers[p.traveller];
    if (!t) throw new SeatError("Seat picked for a traveller who isn't on this booking.");
    if (t.type === "INFANT") throw new SeatError("Infants travel on an adult's lap, so they don't get a seat of their own.");
    if (t.type === "CHILD" && seat.legroom) throw new SeatError(`Seat ${seat.seatNo} is in an exit row, which airlines keep for adults. Please pick another seat for the child.`);
    if (seat.booked) throw new SeatError(`Seat ${seat.seatNo} on ${m.from}–${m.to} has just been taken. Please pick another seat.`);
    const key = `${m.segmentId}|${seat.code}`;
    if (taken.has(key)) throw new SeatError(`Seat ${seat.seatNo} is picked twice. Each traveller needs their own seat.`);
    const who = `${m.segmentId}|${p.traveller}`;
    if (perPerson.has(who)) throw new SeatError("Each traveller can have one seat per flight.");
    taken.add(key);
    perPerson.add(who);
    out.push({ traveller: p.traveller, type: "seat", code: seat.code, label: seatLabel(m, seat), amount: seat.amount, segmentId: m.segmentId });
  }
  return out;
}

/** Seats from the saved add-ons, grouped onto each traveller for the supplier booking. */
export function seatsByTraveller(addons: SelectedAddon[], i: number) {
  const s = addons.filter((a) => a.type === "seat" && a.traveller === i && a.segmentId).map((a) => ({ segmentId: a.segmentId!, code: a.code }));
  return s.length ? s : undefined;
}
