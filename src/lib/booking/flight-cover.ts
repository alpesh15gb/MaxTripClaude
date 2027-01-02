import "server-only";
import { offlineReason } from "./sales";
import { amountOnly, tidyCoverText, withoutCruise } from "@/lib/insurance-text";
// TripSafe travel insurance offered inside a flight booking (the way MakeMyTrip, Akasa and others
// add "secure your trip" at checkout). The quote comes from the same TripSafe API as the standalone
// insurance page, using the flight's dates and destination. It is never preselected.
import { cached } from "@/lib/search-cache";
import { activeRules, markupFor, pickRule } from "@/lib/pricing";
import { insurance, isReturnSeg, searchLegs, SupplierError } from "@/lib/providers";
import { OFFER } from "@/lib/site/offer";
import { airportOf } from "@/lib/airports";
import type { InsurancePlan, InsuranceSearch } from "@/lib/providers/types";
import type { Itinerary, Traveller } from "./types";

type FlightIt = Extract<Itinerary, { kind: "FLIGHT" }>;

/** What the shopper picked, kept on the booking (Booking.insurance). */
export interface FlightCover {
  plan: InsurancePlan;
  search: InsuranceSearch;
  /** Premium TripSafe charges us. */
  net: number;
  /** What the shopper pays for it (premium plus any INSURANCE markup rule). */
  sell: number;
  /** ISSUING: the insurer is being asked right now. */
  status: "SELECTED" | "ISSUING" | "ISSUED" | "PENDING" | "FAILED";
  policies?: string;
  supplierRef?: string;
  reason?: string;
  refunded?: number;
}

/** A plan as the checkout shows it. */
export interface CoverOffer {
  id: string;
  name: string;
  insurer: string;
  price: number;
  sumInsured?: string;
  highlights: string[];
  covers: { label: string; amount: string }[];
  recommended: boolean;
}

export const coverEnabled = () => OFFER.insurance && process.env.FLIGHT_INSURANCE !== "off";

const DEFAULT_AGE = { ADULT: 30, CHILD: 8, INFANT: 1 } as const;
// The supplier's country for the airport wins; then our airport list. An airport neither knows is
// taken as Indian, since TripJack names the country for every airport it returns.
const inIndia = (code: string, country?: string) => {
  if (country) return /^(in|india)$/i.test(country.trim());
  const a = airportOf(code);
  return a ? a.country === "India" : true;
};
const COUNTRY_NAME = (code: string) => {
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
};

/**
 * Domestic when every airport of the trip is in India. Otherwise the country being visited: the
 * destination airport's, or the origin's for a trip back home (a stopover country isn't it).
 */
export function coverSearchFor(it: FlightIt, ages: number[]): InsuranceSearch | null {
  const segs = it.option.segments;
  const countryOf = (code: string) => segs.find((s) => s.to === code)?.toCountry ?? segs.find((s) => s.from === code)?.fromCountry;
  const ends = searchLegs(it.search).flatMap((l) => [l.to, l.from]).map((code) => ({ code, country: countryOf(code) }));
  const stops = segs.flatMap((s) => [
    { code: s.to, country: s.toCountry },
    { code: s.from, country: s.fromCountry },
  ]);
  const abroad = ends.find((p) => !inIndia(p.code, p.country)) ?? stops.find((p) => !inIndia(p.code, p.country));
  const lastOnward = segs.filter((s) => !isReturnSeg(s)).at(-1);
  const endDate = it.search.returnDate ?? (lastOnward?.arrive.slice(0, 10) || it.search.date);
  if (!abroad) return { tripType: "DOMESTIC", destination: "India", startDate: it.search.date, endDate, travellers: ages.length, ages };
  const c = abroad.country;
  const country = c ? (/^[A-Z]{2}$/i.test(c) ? COUNTRY_NAME(c) : c) : airportOf(abroad.code)?.country;
  if (!country) return null;
  return { tripType: "INTERNATIONAL", destination: country, startDate: it.search.date, endDate, travellers: ages.length, ages };
}

export const defaultAges = (it: FlightIt) => [
  ...Array(it.search.pax.adults).fill(DEFAULT_AGE.ADULT),
  ...Array(it.search.pax.children).fill(DEFAULT_AGE.CHILD),
  ...Array(it.search.pax.infants).fill(DEFAULT_AGE.INFANT),
];

export function ageOn(dob: string, day: string) {
  const a = new Date(`${dob}T00:00:00Z`);
  const b = new Date(`${day}T00:00:00Z`);
  let y = b.getUTCFullYear() - a.getUTCFullYear();
  if (b.getUTCMonth() < a.getUTCMonth() || (b.getUTCMonth() === a.getUTCMonth() && b.getUTCDate() < a.getUTCDate())) y--;
  return Math.max(0, y);
}

async function sellPrice(net: number, s: InsuranceSearch, channel: "B2C" | "CORPORATE", companyId?: string | null) {
  const rule = pickRule(await activeRules(), { product: "INSURANCE", channel, companyId, domestic: s.tripType === "DOMESTIC" });
  return Math.round(net + markupFor(net, rule));
}

/** Plans for this search (cached 10 minutes, the same for every shopper with these ages). */
export async function quoteCover(s: InsuranceSearch): Promise<InsurancePlan[]> {
  const key = ["COVER", s.tripType, s.destination, s.startDate, s.endDate, s.ages.join(".")].join("|");
  const r = await cached(key, { freshMs: 10 * 60_000, staleMs: 10 * 60_000 }, () => insurance().quote(s));
  return r.value;
}

/**
 * Offers for the checkout page. Gives up quietly (no offer) when TripSafe has no plan, isn't
 * reachable, or takes longer than 4 seconds, so the flight checkout is never held up by it.
 */
export async function coverOffers(it: FlightIt, channel: "B2C" | "CORPORATE", companyId?: string | null): Promise<{ search: InsuranceSearch; offers: CoverOffer[] } | null> {
  if (!coverEnabled() || (await offlineReason("INSURANCE"))) return null;
  const search = coverSearchFor(it, defaultAges(it));
  if (!search) return null;
  try {
    const plans = await Promise.race([quoteCover(search), new Promise<never>((_, no) => setTimeout(() => no(new Error("timeout")), 4000))]);
    const offers = await Promise.all(
      plans.slice(0, 3).map(async (p) => ({
        id: p.id,
        name: p.name,
        insurer: p.insurer,
        price: await sellPrice(p.premium, search, channel, companyId),
        sumInsured: p.sumInsuredLabel ? amountOnly(p.sumInsuredLabel) : undefined,
        // A cruise benefit means nothing on a flight, so it isn't one of the points shown there.
        highlights: withoutCruise(p.highlights).slice(0, 3),
        covers: p.covers.filter((c) => !/cruise/i.test(c.label)).slice(0, 4).map((c) => ({ label: tidyCoverText(c.label), amount: amountOnly(c.amount) })),
        recommended: !!p.recommended,
      })),
    );
    if (offers.length && !offers.some((o) => o.recommended)) offers[0].recommended = true;
    return offers.length ? { search, offers } : null;
  } catch (e) {
    if (!(e instanceof SupplierError) && (e as Error).message !== "timeout") console.warn("[cover] quote failed:", (e as Error).message);
    return null;
  }
}

/**
 * Prices the picked plan for the real travellers (ages from their dates of birth) when the shopper
 * saves their details. Throws a SupplierError when the plan can't be offered for them.
 */
export async function priceCover(it: FlightIt, travellers: Traveller[], planId: string, channel: "B2C" | "CORPORATE", companyId?: string | null): Promise<FlightCover> {
  if (!OFFER.insurance || (await offlineReason("INSURANCE"))) throw new SupplierError("We don't offer travel insurance at the moment. Please continue without it.", "NOT_COVERED");
  const ages = travellers.map((t) => (t.dob ? ageOn(t.dob, it.search.date) : DEFAULT_AGE[t.type]));
  const search = coverSearchFor(it, ages);
  if (!search) throw new SupplierError("Travel insurance isn't available for this trip.", "NOT_COVERED");
  const plans = await quoteCover(search);
  const plan = plans.find((p) => p.id === planId);
  if (!plan) throw new SupplierError("That insurance plan isn't available for these travellers. Please pick another or continue without it.", "PLAN_GONE");
  return { plan, search, net: plan.premium, sell: await sellPrice(plan.premium, search, channel, companyId), status: "SELECTED" };
}

