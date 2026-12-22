import "server-only";
import type { FunnelSession } from "@prisma/client";
import { safeJson, money } from "@/lib/format";
import { cabSearchUrl, flightSearchUrl, hotelSearchUrl, insuranceSearchUrl } from "@/lib/search-params";
import type { CabSearch, FlightSearch, HotelSearch, InsuranceSearch } from "@/lib/providers/types";

const LANDING: Record<string, string> = { FLIGHT: "/flights", HOTEL: "/hotels", CAB: "/cabs", INSURANCE: "/insurance" };

export const appUrl = () => (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");

/** Best link to put the shopper back where they were: their exact search if we have it. */
export function resumePath(s: Pick<FunnelSession, "product" | "search" | "searchLabel">) {
  const q = safeJson<Record<string, unknown>>(s.search, {});
  try {
    if (s.product === "FLIGHT" && q.from && q.to && q.date && q.pax) return flightSearchUrl(q as unknown as FlightSearch);
    if (s.product === "HOTEL" && q.city && q.checkIn && q.checkOut && Array.isArray(q.rooms)) return hotelSearchUrl(q as unknown as HotelSearch);
    if (s.product === "CAB" && q.from && q.date && q.time && q.tripType) return cabSearchUrl(q as unknown as CabSearch);
    if (s.product === "INSURANCE" && q.destination && q.startDate && q.endDate && Array.isArray(q.ages)) return insuranceSearchUrl(q as unknown as InsuranceSearch);
  } catch {
    /* fall through */
  }
  // Older journeys only kept a label like "HYD → GOI": still deep-link the route.
  const m = s.product === "FLIGHT" ? /^([A-Z]{3})\s*→\s*([A-Z]{3})/.exec(s.searchLabel ?? "") : null;
  if (m) return `/flights?from=${m[1]}&to=${m[2]}`;
  return LANDING[s.product] ?? "/";
}

/** Shoppers type these themselves and staff send them on, so only plain words get through: no links, no line breaks. */
const plainName = (s: string | null | undefined) => {
  const first = (s ?? "").trim().split(/\s+/)[0] ?? "";
  return /^[\p{L}\p{M}'’-]{1,30}$/u.test(first) ? first : "";
};
function plainLabel(s: string | null | undefined) {
  const t = (s ?? "").replace(/[\p{C}\s]+/gu, " ").trim();
  if (!t || /:\/\/|www\.|\b[a-z0-9-]+\.(?:[a-z]{2,})(?:\/|\b)/i.test(t)) return "";
  return t.slice(0, 160);
}

/** Friendly WhatsApp / email text. Only generated for copying — nothing is sent. */
export function recoveryMessage(s: Pick<FunnelSession, "product" | "search" | "searchLabel" | "itemLabel" | "itemPrice" | "name">, supportPhone: string) {
  const first = plainName(s.name);
  const what = plainLabel(s.itemLabel) || plainLabel(s.searchLabel) || "your trip";
  const noun = { FLIGHT: "flight", HOTEL: "stay", CAB: "cab", INSURANCE: "travel insurance" }[s.product] ?? "trip";
  const link = appUrl() + resumePath(s);
  return [
    `Hi${first ? ` ${first}` : ""}, this is MaxTravel.`,
    `You were looking at a ${noun}: ${what}${s.itemPrice ? ` (from ${money(s.itemPrice)})` : ""}.`,
    `Prices and availability can change quickly, so here's a link to pick up right where you left off: ${link}`,
    `Questions or need help booking? Call us on ${supportPhone} — happy to help.`,
  ].join("\n\n");
}
