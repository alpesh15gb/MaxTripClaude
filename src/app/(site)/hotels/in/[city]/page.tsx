import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, BedDouble, MapPin, Plane } from "lucide-react";
import { HotelSearchForm } from "@/components/search/hotel-search-form";
import { ProductHero } from "@/components/booking/product-hero";
import { DestinationImage } from "@/components/destination-image";
import { JsonLd } from "@/components/site/json-ld";
import { CITY_BY_CODE } from "@/lib/providers/mock/data";
import { HOTEL_CITIES, cityPath, flightRouteFromHyderabad, parseCitySlug } from "@/lib/site/cities";
import { breadcrumbSchema, pageMetadata } from "@/lib/site/seo";
import { hotelSearchUrl } from "@/lib/search-params";
import { addDays, toDay } from "@/lib/format";
import { feeNote } from "@/lib/pricing";
import { BRAND } from "@/lib/brand";

// Hotels in one city, for search engines and shared links. This page never calls the hotel supplier:
// the search form and the "see hotels" link start the live search when the shopper asks for it.
export const revalidate = 3600;
// Every city page is built ahead. Any other address shows "page not found" with noindex, though the hotels
// loading screen has by then already started the response with 200.
export const dynamicParams = false;
export function generateStaticParams() {
  return HOTEL_CITIES.map((code) => ({ city: cityPath(code).split("/").pop()! }));
}

type P = { params: Promise<{ city: string }> };

const placeOf = (c: { name: string; state: string; country: string }) => (c.state === c.name ? c.country : `${c.state}, ${c.country}`);

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const c = parseCitySlug((await params).city);
  if (!c) return { title: "Hotels" };
  return pageMetadata({
    title: `Hotels in ${c.name}: compare stays and book`,
    description: `Compare hotels and resorts in ${c.name}, ${placeOf(c)}, in areas like ${c.areas.slice(0, 3).join(", ")}. Final price with taxes shown upfront. Book with ${BRAND.name}, Secunderabad.`,
    path: cityPath(c.code),
  });
}

export default async function HotelCityPage({ params }: P) {
  const c = parseCitySlug((await params).city);
  if (!c) notFound();
  const checkIn = toDay(addDays(new Date(), 7));
  const checkOut = toDay(addDays(new Date(), 9));
  const fees = await feeNote("HOTEL", "B2C").catch(() => "Includes taxes");
  const flights = flightRouteFromHyderabad(c);
  const others = HOTEL_CITIES.filter((code) => code !== c.code).map((code) => CITY_BY_CODE[code]);

  return (
    <div className="min-h-dvh bg-ink-50 pb-16">
      <JsonLd data={breadcrumbSchema([["Hotels", "/hotels"], [`Hotels in ${c.name}`, cityPath(c.code)]])} />
      <ProductHero
        maxi="hotel"
        eyebrow="Hotels"
        icon={<BedDouble className="h-3.5 w-3.5" />}
        title={<>Hotels in {c.name}</>}
        sub={`${c.tagline}. Compare hotels, resorts and homestays in ${c.name}, ${placeOf(c)}, and see the final price with taxes before you pay.`}
      >
        <HotelSearchForm initial={{ city: c.code }} />
      </ProductHero>

      <div className="container-page relative -mt-10 grid gap-6 lg:grid-cols-[1fr_320px]">
        <section className="rounded-2xl border border-ink-100 bg-white p-5 shadow-soft sm:p-6">
          <h2 className="font-bold text-ink-900">Popular areas to stay in {c.name}</h2>
          <ul className="mt-4 grid gap-2 sm:grid-cols-2">
            {c.areas.map((a) => (
              <li key={a} className="flex items-center gap-2 rounded-xl border border-ink-100 px-4 py-3 text-sm font-semibold text-ink-800">
                <MapPin className="h-4 w-4 shrink-0 text-brand-600" aria-hidden /> {a}
              </li>
            ))}
          </ul>
          <p className="mt-4 text-sm text-ink-600">
            Search your dates to see the hotels with rooms free, their photos, room types and cancellation rules. Prices are per stay for the rooms you choose. {fees}.
          </p>
          <Link
            href={hotelSearchUrl({ city: c.code, checkIn, checkOut, rooms: [{ adults: 2, children: 0 }] })}
            className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand-600 px-5 text-sm font-bold text-white hover:bg-brand-700"
          >
            See hotels in {c.name} next week <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </section>

        <aside className="space-y-4">
          <div className="relative h-44 overflow-hidden rounded-2xl shadow-soft ring-1 ring-ink-100">
            <DestinationImage code={c.code} art={c.art} name={`${c.name}, ${placeOf(c)}`} sizes="(min-width: 1024px) 320px, 100vw" />
          </div>
          {flights && (
            <Link href={flights} className="flex items-center gap-3 rounded-2xl border border-ink-100 bg-white p-4 text-sm font-semibold text-ink-800 shadow-soft hover:border-brand-300">
              <Plane className="h-4 w-4 text-brand-600" aria-hidden /> Hyderabad to {c.name} flights <ArrowRight className="ml-auto h-4 w-4 text-ink-400" />
            </Link>
          )}
          <div className="rounded-2xl border border-ink-100 bg-white p-4 text-sm text-ink-600 shadow-soft">
            <p className="font-bold text-ink-900">Need a hand choosing?</p>
            <p className="mt-1">Call {BRAND.phone} ({BRAND.hoursShort}) or visit our desk in Ramgopalpet, Secunderabad. We can also plan a full {c.name} holiday with flights and sightseeing.</p>
            <Link href="/tours" className="mt-2 inline-flex font-semibold text-brand-700 hover:underline">Plan a holiday</Link>
          </div>
        </aside>
      </div>

      <section className="container-page mt-8">
        <h2 className="text-sm font-bold uppercase tracking-[0.14em] text-ink-400">Hotels in other cities</h2>
        <ul className="mt-3 flex flex-wrap gap-2">
          {others.map((o) => (
            <li key={o.code}>
              <Link href={cityPath(o.code)} className="inline-flex min-h-9 items-center rounded-full border border-ink-200 bg-white px-3 text-xs font-semibold text-ink-700 hover:border-brand-300">
                Hotels in {o.name}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
