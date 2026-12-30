import { searchError } from "@/lib/search/friendly";
import { currentVisitor } from "@/lib/search/limit";
import type { Metadata } from "next";
import Link from "next/link";
import { BedDouble } from "lucide-react";
import { HotelSearchForm } from "@/components/search/hotel-search-form";
import { HotelResults, type PricedHotel } from "@/components/hotels/hotel-results";
import { ProductHero, ResultsBar } from "@/components/booking/product-hero";
import { DestinationImage } from "@/components/destination-image";
import { EmptyState, LinkButton, SectionTitle } from "@/components/ui";
import { Maxi } from "@/components/maxi";
import type { HotelSearch, HotelSummary } from "@/lib/providers";
import { searchHotels } from "@/lib/search/hotels";
import { SearchProgress } from "@/components/search/search-progress";
import { HotelScan } from "@/components/search/search-scene";
import { PriceFreshness } from "@/components/search/price-freshness";
import { HotelResultsSkeleton } from "@/components/hotels/results-skeleton";
import { Suspense } from "react";
import { OFFER } from "@/lib/site/offer";
import { CITIES, CITY_BY_CODE, sellsCity } from "@/lib/providers/mock/data";
import { DateNotice } from "@/components/search/date-notice";
import { get, hotelSearchQuery, parseHotelSearch } from "@/lib/search-params";
import { feeNote, priceList } from "@/lib/pricing";
import { currentActor } from "@/app/actions/booking";
import { track } from "@/lib/funnel";
import { fmtDate, nightsBetween } from "@/lib/format";
import { cityPath } from "@/lib/site/cities";
import { pageMetadata } from "@/lib/site/seo";

type SP = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({ searchParams }: { searchParams: SP }): Promise<Metadata> {
  const q = parseHotelSearch(await searchParams);
  const city = q ? CITY_BY_CODE[q.city]?.name ?? q.city : null;
  if (city) return { title: `Hotels in ${city}`, alternates: { canonical: cityPath(q!.city) } };
  return pageMetadata({
    title: "Hotels, resorts & homestays",
    description: `Compare hotels, resorts and homestays in Goa, Delhi, Mumbai, Bengaluru, ${OFFER.international ? "Dubai, Bali" : "Jaipur, Kochi"} and more. Final price with taxes shown upfront, booked with a real travel desk.`,
    path: "/hotels",
  });
}

export default async function HotelsPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const q = parseHotelSearch(sp);
  if (!q) return <Landing />;
  const fresh = sp.fresh === "1";
  const cityName = CITY_BY_CODE[q.city]?.name ?? q.city;

  return (
    <div className="min-h-dvh bg-ink-50 pb-16">
      <ResultsBar>
        <HotelSearchForm initial={q} compact />
      </ResultsBar>
      {get(sp, "in") && get(sp, "in") !== q.checkIn && (
        <div className="container-page pt-6">
          <DateNotice asked={get(sp, "in")} used={q.checkIn} what="check-in" />
        </div>
      )}
      <Suspense
        key={hotelSearchQuery(q) + (fresh ? "#fresh" : "")}
        fallback={
          <div className="container-page py-6">
            <SearchProgress steps={[`Finding stays in ${cityName}`, "Checking room availability", "Comparing prices and offers", "Sorting the best stays for you"]} expectMs={8000}>
              <HotelScan city={cityName} />
            </SearchProgress>
            <HotelResultsSkeleton />
          </div>
        }
      >
        <HotelResultsSection q={q} fresh={fresh} />
      </Suspense>
    </div>
  );
}

async function HotelResultsSection({ q, fresh }: { q: HotelSearch; fresh: boolean }) {
  const cityName = CITY_BY_CODE[q.city]?.name ?? q.city;
  const nights = nightsBetween(q.checkIn, q.checkOut);
  const rooms = q.rooms.length;
  let list: HotelSummary[] = [];
  let at = Date.now();
  let stale = false;
  let error: string | null = null;
  try {
    const res = await searchHotels(q, { fresh, visitor: await currentVisitor() });
    list = res.value;
    at = res.at;
    stale = res.source === "stale";
  } catch (e) {
    error = searchError(e, "We couldn't load hotels right now. Please try again in a moment.");
  }
  const actor = await currentActor();
  const totals = await priceList(
    list,
    (h) => h.totalFrom,
    (h) => ({ product: "HOTEL", channel: actor.channel, companyId: actor.companyId, city: q.city, stars: h.stars }),
  );
  const items: PricedHotel[] = list.map(({ fromPrice: _net, totalFrom: _netTotal, ...h }, i) => ({ h, total: totals[i], perNight: Math.round(totals[i] / nights / rooms) }));
  const guests = q.rooms.reduce((a, r) => a + r.adults + r.children, 0);
  if (!error) await track({
    product: "HOTEL",
    stage: "RESULTS",
    search: q,
    searchLabel: `${cityName} · ${fmtDate(q.checkIn)} – ${fmtDate(q.checkOut)} · ${guests} guest${guests > 1 ? "s" : ""}`,
    userId: actor.userId,
    detail: `${items.length} results`,
  });

  if (error || items.length === 0) {
    return (
      <div className="container-page py-10">
          <EmptyState
          art={<Maxi pose={error ? "sorry" : "searching"} className="h-28" />}
          title={error ? "We couldn't load stays" : `No stays found in ${cityName}`}
          body={error ?? "Try different dates or remove the star filter."}
          action={<LinkButton href={`/hotels?${hotelSearchQuery({ ...q, stars: undefined })}${error ? "&fresh=1" : ""}`} variant="secondary">Search again</LinkButton>}
        />
      </div>
    );
  }
  return (
    <>
      <div className="container-page pt-4">
        <PriceFreshness
          at={at}
          refreshHref={`/hotels?${hotelSearchQuery(q)}&fresh=1`}
          feeNote={await feeNote("HOTEL", actor.channel)}
          watch={stale ? { kind: "hotel", q: hotelSearchQuery(q) } : undefined}
        />
      </div>
      <HotelResults items={items} query={hotelSearchQuery(q)} nights={nights} rooms={rooms} cityName={cityName} />
    </>
  );
}

function Landing() {
  const popular = CITIES.filter((c) => c.popular && sellsCity(c.code));
  return (
    <div className="min-h-dvh bg-ink-50 pb-20">
      <ProductHero
        maxi="hotel"
        eyebrow="Hotels & resorts"
        icon={<BedDouble className="h-3.5 w-3.5" />}
        title={
          <>
            Stays you&apos;ll love, <span className="text-accent-300">prices you&apos;ll trust</span>
          </>
        }
        sub="From beach resorts to business hotels — free cancellation on most stays and the final price shown upfront."
      >
        <HotelSearchForm />
      </ProductHero>
      <section className="container-page -mt-10 relative">
        <div className="rounded-3xl border border-ink-100 bg-white p-5 shadow-soft sm:p-8">
          <SectionTitle eyebrow="Stays" title="Hotels by city" sub="Tap a city to see rooms and prices." />
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {popular.map((c) => (
              <li key={c.code}>
                <Link href={cityPath(c.code)} className="group block overflow-hidden rounded-2xl ring-1 ring-ink-100 transition hover:-translate-y-0.5 hover:shadow-lift">
                  <div className="relative h-32 sm:h-40">
                    <DestinationImage code={c.code} art={c.art} name={c.name} sizes="(min-width: 1024px) 20vw, (min-width: 640px) 33vw, 50vw" />
                    <div className="absolute inset-0 bg-gradient-to-t from-ink-950/75 via-ink-950/10 to-transparent" />
                    <div className="absolute inset-x-3 bottom-3 text-white">
                      <p className="font-bold leading-tight">{c.name}</p>
                      <p className="truncate text-xs text-white/80">{c.tagline}</p>
                    </div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
