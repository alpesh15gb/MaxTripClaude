import type { Metadata } from "next";
import Link from "next/link";
import { BedDouble, Hotel as HotelIcon } from "lucide-react";
import { HotelSearchForm } from "@/components/search/hotel-search-form";
import { HotelResults, type PricedHotel } from "@/components/hotels/hotel-results";
import { ProductHero, ResultsBar } from "@/components/booking/product-hero";
import { Art } from "@/components/art";
import { EmptyState, LinkButton, SectionTitle } from "@/components/ui";
import { hotels, type HotelSummary } from "@/lib/providers";
import { CITIES, CITY_BY_CODE } from "@/lib/providers/mock/data";
import { hotelSearchQuery, parseHotelSearch } from "@/lib/search-params";
import { priceList } from "@/lib/pricing";
import { currentActor } from "@/app/actions/booking";
import { track } from "@/lib/funnel";
import { fmtDate, nightsBetween } from "@/lib/format";

type SP = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({ searchParams }: { searchParams: SP }): Promise<Metadata> {
  const q = parseHotelSearch(await searchParams);
  const city = q ? CITY_BY_CODE[q.city]?.name ?? q.city : null;
  return { title: city ? `Hotels in ${city}` : "Hotels & homestays" };
}

export default async function HotelsPage({ searchParams }: { searchParams: SP }) {
  const q = parseHotelSearch(await searchParams);
  if (!q) return <Landing />;

  const cityName = CITY_BY_CODE[q.city]?.name ?? q.city;
  const nights = nightsBetween(q.checkIn, q.checkOut);
  const rooms = q.rooms.length;
  let list: HotelSummary[] = [];
  let error: string | null = null;
  try {
    list = await hotels().search(q);
  } catch (e) {
    error = (e as Error).message || "We couldn't load hotels right now.";
  }
  const actor = await currentActor();
  const totals = await priceList(
    list,
    (h) => h.totalFrom,
    (h) => ({ product: "HOTEL", channel: actor.channel, companyId: actor.companyId, city: q.city, stars: h.stars }),
  );
  const items: PricedHotel[] = list.map((h, i) => ({ h, total: totals[i], perNight: Math.round(totals[i] / nights / rooms) }));
  const guests = q.rooms.reduce((a, r) => a + r.adults + r.children, 0);
  await track({
    product: "HOTEL",
    stage: "RESULTS",
    search: q,
    searchLabel: `${cityName} · ${fmtDate(q.checkIn)} – ${fmtDate(q.checkOut)} · ${guests} guest${guests > 1 ? "s" : ""}`,
    userId: actor.userId,
    detail: `${items.length} results`,
  });

  return (
    <div className="min-h-dvh bg-ink-50 pb-16">
      <ResultsBar>
        <HotelSearchForm initial={q} compact />
      </ResultsBar>
      {error || items.length === 0 ? (
        <div className="container-page py-10">
          <EmptyState
            icon={<HotelIcon className="h-6 w-6" />}
            title={error ? "We couldn't load stays" : `No stays found in ${cityName}`}
            body={error ?? "Try different dates or remove the star filter."}
            action={<LinkButton href={`/hotels?${hotelSearchQuery({ ...q, stars: undefined })}`} variant="secondary">Search again</LinkButton>}
          />
        </div>
      ) : (
        <HotelResults items={items} query={hotelSearchQuery(q)} nights={nights} rooms={rooms} cityName={cityName} />
      )}
    </div>
  );
}

function Landing() {
  const popular = CITIES.filter((c) => c.popular);
  return (
    <div className="min-h-dvh bg-ink-50 pb-20">
      <ProductHero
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
          <SectionTitle eyebrow="Trending" title="Popular hotel destinations" sub="Tap a city to see this week's best stays." />
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {popular.map((c) => (
              <li key={c.code}>
                <Link href={`/hotels?city=${c.code}`} className="group block overflow-hidden rounded-2xl ring-1 ring-ink-100 transition hover:-translate-y-0.5 hover:shadow-lift">
                  <div className="relative h-32 sm:h-40">
                    <Art variant={c.art} label={c.name} />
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
