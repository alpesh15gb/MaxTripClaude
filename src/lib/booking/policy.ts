import { OFFER } from "@/lib/site/offer";
import type { TravelPolicy } from "@prisma/client";
import { CABIN_RANK, CABIN_LABEL, type Cabin } from "@/lib/providers/types";
import { isDomestic } from "@/lib/providers/mock/data";
import { searchLegs } from "@/lib/providers/types";
import type { Itinerary } from "./types";
import { money } from "@/lib/format";

/** Returns human-readable policy breaches for a corporate booking (empty = in policy). */
/** `total` should be the fare value the customer sees (fare and add-ons), without the convenience fee and its GST. */
export function policyViolations(policy: TravelPolicy | null | undefined, it: Itinerary, total: number, travelDate?: Date | null, opts: { insured?: boolean } = {}): string[] {
  if (!policy) return [];
  const v: string[] = [];
  if (travelDate) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const day = new Date(travelDate);
    day.setHours(0, 0, 0, 0);
    const days = Math.round((day.getTime() - today.getTime()) / 86400000);
    if (days < policy.minAdvanceDays) v.push(`Booked ${Math.max(0, days)} day(s) ahead; policy asks for ${policy.minAdvanceDays}.`);
  }
  if (it.kind === "FLIGHT") {
    const cabin = it.fare.cabin as Cabin;
    if (CABIN_RANK[cabin] > CABIN_RANK[policy.maxCabin as Cabin]) v.push(`${CABIN_LABEL[cabin]} is above the allowed ${CABIN_LABEL[policy.maxCabin as Cabin]} cabin.`);
    const pax = it.search.pax.adults + it.search.pax.children;
    if (total / Math.max(1, pax) > policy.maxFlightFare) v.push(`Fare of ${money(total / Math.max(1, pax))} per traveller is above the ${money(policy.maxFlightFare)} limit.`);
    if (OFFER.insurance && policy.insuranceMandatory && !opts.insured && searchLegs(it.search).some((l) => !isDomestic(l.from, l.to))) v.push("Travel insurance is required for trips abroad.");
  }
  if (it.kind === "HOTEL") {
    const perNight = total / Math.max(1, it.nights) / Math.max(1, it.search.rooms.length);
    if (perNight > policy.maxHotelPerNight) v.push(`${money(perNight)} per room-night is above the ${money(policy.maxHotelPerNight)} limit.`);
    if (it.hotel.stars > policy.maxHotelStars) v.push(`${it.hotel.stars}-star hotel is above the ${policy.maxHotelStars}-star limit.`);
  }
  if (it.kind === "CAB") {
    const allowed = policy.allowedCabTypes.split(",");
    if (!allowed.includes(it.cab.category)) v.push(`${it.cab.category.toLowerCase()} cabs aren't in your company's allowed list.`);
  }
  return v;
}

export function needsApproval(policy: TravelPolicy | null | undefined, violations: string[]) {
  if (!policy) return false;
  if (policy.approvalMode === "ALWAYS") return true;
  if (policy.approvalMode === "NEVER") return false;
  return violations.length > 0;
}
