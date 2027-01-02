import { placeLine } from "@/lib/hotels/text";
// "Complete your trip" suggestions after a booking, prefilled from the itinerary.
import { OFFER } from "@/lib/site/offer";
import Link from "next/link";
import { ArrowRight, BedDouble, Car, ShieldCheck, Plane } from "lucide-react";
import type { Itinerary } from "@/lib/booking/types";
import { airportOf } from "@/lib/airports";
import { AIRPORTS, CITIES, CITY_BY_CODE, isDomestic, sellsCity } from "@/lib/providers/mock/data";
import { searchLegs, tripWays } from "@/lib/providers/types";
import { cabSearchUrl, flightSearchUrl, hotelSearchUrl, insuranceSearchUrl } from "@/lib/search-params";
import { addDays, toDay } from "@/lib/format";

interface Offer {
  href: string;
  icon: typeof Car;
  title: string;
  body: string;
  tone: string;
}

const cityCode = (name: string) => CITIES.find((c) => c.name.toLowerCase() === name.toLowerCase())?.code;
const airportForCity = (name: string) => AIRPORTS.find((a) => a.city.toLowerCase() === name.toLowerCase() && a.country === "India");

export function crossSellFor(it: Itinerary): Offer[] {
  const out: Offer[] = [];
  if (it.kind === "FLIGHT") {
    // The first place the trip goes to.
    const onward = tripWays(it.option.segments)[0];
    const last = onward[onward.length - 1];
    const asked = searchLegs(it.search);
    const abroad = asked.find((l) => !isDomestic(l.from, l.to));
    const endDate = it.search.returnDate ?? it.search.legs?.at(-1)?.date;
    const ap = airportOf(last.to);
    const pax = it.search.pax;
    if (ap?.country === "India") {
      out.push({
        href: cabSearchUrl({ tripType: "AIRPORT", from: `${ap.city} Airport (${ap.code})`, date: last.arrive.slice(0, 10), time: last.arrive.slice(11, 16) }),
        icon: Car,
        title: `Need a cab from ${ap.city} airport?`,
        body: "Fixed fares. Add your flight number for the driver.",
        tone: "bg-accent-50 text-accent-600",
      });
    }
    const cc = ap ? cityCode(ap.city) : undefined;
    if (cc && sellsCity(cc)) {
      out.push({
        href: hotelSearchUrl({ city: cc, checkIn: last.arrive.slice(0, 10), checkOut: it.search.returnDate ?? it.search.legs?.[1].date ?? toDay(addDays(new Date(last.arrive.slice(0, 10)), 2)), rooms: [{ adults: Math.min(4, Math.max(1, pax.adults)), children: Math.min(3, pax.children) }] }),
        icon: BedDouble,
        title: `Stays in ${ap!.city}`,
        body: "Hand-picked hotels with free cancellation.",
        tone: "bg-brand-50 text-brand-600",
      });
    }
    if (OFFER.insurance) out.push({
      href: insuranceSearchUrl({
        tripType: abroad ? "INTERNATIONAL" : "DOMESTIC",
        destination: abroad && it.search.legs ? (airportOf(abroad.to)?.city ?? abroad.to) : (ap?.city ?? it.search.to),
        startDate: it.search.date,
        endDate: endDate ?? it.search.date,
        travellers: pax.adults + pax.children,
        ages: [],
      }),
      icon: ShieldCheck,
      title: "Insure this trip",
      body: "Medical, delays and baggage cover from ₹49.",
      tone: "bg-emerald-50 text-emerald-600",
    });
  } else if (it.kind === "HOTEL") {
    // The supplier may name the hotel's town or spell the city its own way, so go by the city that was searched.
    const city = CITY_BY_CODE[it.search.city];
    const ap = airportForCity(city?.name ?? it.hotel.city);
    if (ap) {
      out.push({
        href: cabSearchUrl({ tripType: "AIRPORT", from: `${ap.city} Airport (${ap.code})`, to: placeLine(it.hotel.name, it.hotel.area, it.hotel.city), date: it.search.checkIn, time: "12:00" }),
        icon: Car,
        title: "Airport transfer to your hotel",
        body: `${ap.city} airport → ${it.hotel.area || it.hotel.city}, fixed fare.`,
        tone: "bg-accent-50 text-accent-600",
      });
      out.push({ href: `/flights?to=${ap.code}&date=${it.search.checkIn}`, icon: Plane, title: `Flights to ${it.hotel.city}`, body: "Compare fares across airlines.", tone: "bg-brand-50 text-brand-600" });
    }
    const intl = !!city && city.country !== "India";
    const guests = it.search.rooms.reduce((a, r) => a + r.adults, 0);
    if (OFFER.insurance) out.push({
      href: insuranceSearchUrl({ tripType: intl ? "INTERNATIONAL" : "DOMESTIC", destination: it.hotel.city, startDate: it.search.checkIn, endDate: it.search.checkOut, travellers: guests, ages: [] }),
      icon: ShieldCheck,
      title: "Insure your stay",
      body: "Trip cancellation and medical cover.",
      tone: "bg-emerald-50 text-emerald-600",
    });
  } else {
    out.push({ href: "/hotels", icon: BedDouble, title: "Find a stay", body: "Hotels with free cancellation.", tone: "bg-brand-50 text-brand-600" });
    out.push({ href: "/flights", icon: Plane, title: "Book a flight", body: "Compare fares and airlines.", tone: "bg-accent-50 text-accent-600" });
  }
  return out.slice(0, 3);
}

export function CrossSell({ it }: { it: Itinerary }) {
  const offers = crossSellFor(it);
  if (!offers.length) return null;
  return (
    <section>
      <h2 className="mb-3 text-base font-bold text-ink-900">Complete your trip</h2>
      <ul className="space-y-3">
        {offers.map(({ href, icon: I, title, body, tone }) => (
          <li key={title}>
            <Link href={href} className="group flex items-center gap-3 rounded-2xl border border-ink-100 bg-white p-4 shadow-soft transition hover:-translate-y-0.5 hover:shadow-lift">
              <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${tone}`}>
                <I className="h-5 w-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold text-ink-900">{title}</span>
                <span className="block text-xs text-ink-500">{body}</span>
              </span>
              <ArrowRight className="h-4 w-4 text-ink-400 transition group-hover:translate-x-0.5 group-hover:text-brand-600" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
