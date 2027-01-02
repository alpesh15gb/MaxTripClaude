// What the flight e-ticket shows, worked out from a saved booking. Page: components/booking/flight-ticket.tsx.
import { airportOf } from "@/lib/airports";
import { terminalLabel, fmtDate } from "@/lib/format";
import { isReturnSeg, tripWays, type Cabin, type FlightSegment } from "@/lib/providers/types";
import type { Itinerary, SelectedAddon, Traveller } from "./types";

type FlightItinerary = Extract<Itinerary, { kind: "FLIGHT" }>;

export const ticketDay = (iso: string, year = true) =>
  fmtDate(iso.slice(0, 10)) + (year ? ` ${iso.slice(0, 4)}` : "");

/** The legs split into the way out and the way back. */
export function journeys(it: FlightItinerary): { out: FlightSegment[]; back: FlightSegment[] } {
  const segs = it.option.segments;
  let at = segs.findIndex(isReturnSeg);
  // Not marked: the way back starts where the trip leaves the destination again.
  if (at < 0 && it.search.returnDate) at = segs.findIndex((s, i) => i > 0 && s.from === it.search.to);
  return at > 0 ? { out: segs.slice(0, at), back: segs.slice(at) } : { out: segs, back: [] };
}

/** Every flight of the trip in order: out and back, or each city pair of a multi-city trip. */
export function flightWays(it: FlightItinerary): FlightSegment[][] {
  if (it.search.legs) return tripWays(it.option.segments);
  const { out, back } = journeys(it);
  return back.length ? [out, back] : [out];
}

/** "Rajiv Gandhi Intl Airport", or "…Intl, Terminal 2" when the terminal is known. */
export function airportLine(code: string, terminal?: string) {
  const name = airportOf(code)?.name.replace(/\bInternational\b/, "Intl").replace(/ Airport$/, "");
  const t = terminalLabel(terminal).replace(" ", "\u00a0"); // "Terminal 2" stays on one line
  if (!name) return t;
  return t ? `${name}, ${t}` : `${name} Airport`;
}

/** "15 Kilograms (01 Piece only)" becomes "15 kg (1 piece)". Text in another shape stays as it is. */
export const tidyBaggage = (s?: string) =>
  (s ?? "")
    .trim()
    .replace(/\s*\b(?:kilograms?|kilos?|kgs?)\b/gi, " kg")
    .replace(/(\d)(?:kilograms?|kilos?|kgs?)\b/gi, "$1 kg")
    .replace(/\(?\b0*(\d+)\s*(?:pieces?|pcs?)(?:\s*only)?\)?/gi, (m, n) => `${m.startsWith("(") ? "(" : ""}${n} piece${n === "1" ? "" : "s"}${m.endsWith(")") ? ")" : ""}`);

/** The weight alone, for the narrow passenger column. */
export const shortBaggage = (s?: string) => {
  const t = tidyBaggage(s);
  return /^(\d+ kg)(?: \(\d+ pieces?\))?$/.exec(t)?.[1] ?? (t || "As per airline");
};

export const isInternational = (segs: FlightSegment[]) =>
  segs.some((s) => {
    const [a, b] = s.fromCountry && s.toCountry ? [s.fromCountry, s.toCountry] : [airportOf(s.from)?.country, airportOf(s.to)?.country];
    return !!a && !!b && a !== b;
  });

/** When to be at the airport: 2 hours before a domestic journey, 3 before an international one. Local time. */
export function reachBy(segs: FlightSegment[]) {
  const t = new Date(Date.parse(`${segs[0].depart.slice(0, 16)}:00Z`) - (isInternational(segs) ? 3 : 2) * 3600_000);
  return Number.isNaN(t.getTime()) ? null : t.toISOString().slice(0, 16);
}

/**
 * A traveller's ticket number. The supplier gives one entry per traveller, with or without infants.
 * Any other count can't be matched to people safely, so nothing is shown.
 */
export function ticketFor(travellers: Pick<Traveller, "type">[], tickets: string[], i: number): string | undefined {
  if (tickets.length === travellers.length) return tickets[i];
  if (travellers[i].type === "INFANT") return undefined;
  if (tickets.length !== travellers.filter((t) => t.type !== "INFANT").length) return undefined;
  return tickets[travellers.slice(0, i).filter((t) => t.type !== "INFANT").length];
}

/** The seat number a traveller picked on a leg. */
export const seatOn = (addons: SelectedAddon[], traveller: number, segmentId: string) =>
  addons.find((a) => a.type === "seat" && a.traveller === traveller && a.segmentId === segmentId)?.label.match(/^(?:Seat )?(\S+)/)?.[1];

export function paxCount(travellers: Pick<Traveller, "type">[]) {
  const n = (t: Traveller["type"]) => travellers.filter((x) => x.type === t).length;
  return ([["ADULT", "Adult", "Adults"], ["CHILD", "Child", "Children"], ["INFANT", "Infant", "Infants"]] as const)
    .filter(([t]) => n(t))
    .map(([t, one, many]) => `${n(t)} ${n(t) === 1 ? one : many}`)
    .join(" · ");
}

/** One PNR for the whole trip, or "HYD-BOM ABC123, BOM-HYD XYZ789" when the airlines gave different ones. */
export function joinPnrs(byRoute: Record<string, string> | undefined): string | undefined {
  const all = Object.entries(byRoute ?? {}).filter(([, v]) => v);
  if (!all.length) return undefined;
  return new Set(all.map(([, v]) => v)).size === 1 ? all[0][1] : all.map(([route, v]) => `${route} ${v}`).join(", ");
}
/** The PNRs in a saved value, with the route when there is more than one. */
export const readPnrs = (saved?: string | null): { route?: string; pnr: string }[] =>
  (saved ?? "")
    .split(",")
    .map((s) => /^(?:(\S+-\S+)\s+)?(.+)$/.exec(s.trim()))
    .filter((m) => m !== null)
    .map((m) => ({ route: m[1], pnr: m[2] }));

/** The legs under each PNR, one barcode each. None when a leg's PNR isn't known. */
export function legsByPnr(segs: FlightSegment[], pnrs: ReturnType<typeof readPnrs>): { pnr: string; segs: FlightSegment[] }[] {
  if (pnrs.length === 1 && !pnrs[0].route) return [{ pnr: pnrs[0].pnr, segs }];
  const groups = new Map<string, FlightSegment[]>();
  for (const s of segs) {
    const pnr = pnrs.find((p) => p.route === `${s.from}-${s.to}`)?.pnr;
    if (!pnr) return [];
    groups.set(pnr, [...(groups.get(pnr) ?? []), s]);
  }
  return [...groups].map(([pnr, g]) => ({ pnr, segs: g }));
}

/** The number without its airline code: fares carry "6E 2134", and older bookings just "2134". */
const bareNumber = (s: Pick<FlightSegment, "airline" | "flightNo">) => {
  const n = s.flightNo.trim().toUpperCase();
  return (n.startsWith(s.airline.toUpperCase()) ? n.slice(s.airline.length) : n).replace(/^[\s-]+/, "") || n;
};
export const flightLabel = (s: Pick<FlightSegment, "airline" | "flightNo">) => `${s.airline} ${bareNumber(s)}`;

const CLASS: Record<Cabin, string> = { ECONOMY: "Y", PREMIUM_ECONOMY: "W", BUSINESS: "C", FIRST: "F" };
const letters = (s: string) => s.normalize("NFD").replace(/[^A-Za-z ]/g, "").trim().toUpperCase();
const dayOfYear = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 0)) / 86400_000);
};

/**
 * The text in a passenger's barcode: airlines' standard layout (IATA BCBP) with the name, PNR and
 * flights. It has no check-in number, because the passenger hasn't checked in: it isn't a boarding pass.
 * Null when a detail is missing or doesn't fit, so a wrong code is never printed.
 */
export function barcodeText(t: Pick<Traveller, "firstName" | "lastName">, legs: { seg: FlightSegment; seat?: string }[], pnr: string, cabin: Cabin): string | null {
  const last = letters(t.lastName);
  const first = letters(t.firstName);
  if (!last || !first || !/^[A-Z0-9]{5,7}$/.test(pnr) || !legs.length || legs.length > 4) return null;
  let out = `M${legs.length}${`${last}/${first}`.slice(0, 20).padEnd(20)}E`;
  for (const { seg, seat } of legs) {
    const flight = /^(\d{1,4})([A-Z]?)$/.exec(bareNumber(seg));
    const day = dayOfYear(seg.depart);
    if (!flight || !/^[A-Z]{3}$/.test(seg.from) || !/^[A-Z]{3}$/.test(seg.to) || !/^[A-Z0-9]{2,3}$/.test(seg.airline) || !(day > 0)) return null;
    const s = /^(\d{1,3})([A-Z])$/.exec(seat ?? "");
    out += pnr.padEnd(7) + seg.from + seg.to + seg.airline.padEnd(3) + flight[1].padStart(4, "0") + (flight[2] || " ");
    out += String(day).padStart(3, "0") + (CLASS[cabin] ?? "Y") + (s ? s[1].padStart(3, "0") + s[2] : "0000") + "00000" + "0" + "00";
  }
  return out;
}
