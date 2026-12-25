import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, BedDouble, Plane } from "lucide-react";
import { FlightSearchForm } from "@/components/search/flight-search-form";
import { AirlineLogo } from "@/components/ui";
import { MaxiBanner } from "@/components/maxi";
import { AIRLINE_BY_CODE, AIRPORT_BY_CODE } from "@/lib/providers/mock/data";
import { POPULAR_ROUTES, parseRouteSlug, routePath } from "@/lib/site/routes";
import { fareCalendar } from "@/lib/search/fare-calendar";
import { flightSearchUrl } from "@/lib/search-params";
import { addDays, fmtDate, money, toDay } from "@/lib/format";
import { BRAND } from "@/lib/brand";
import { feeNote } from "@/lib/pricing";
import { JsonLd } from "@/components/site/json-ld";
import { breadcrumbSchema, pageMetadata } from "@/lib/site/seo";
import { CITIES } from "@/lib/providers/mock/data";
import { cityPath } from "@/lib/site/cities";

export const revalidate = 1800;

type P = { params: Promise<{ route: string }> };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const r = parseRouteSlug((await params).route);
  if (!r) return { title: "Flights" };
  const a = AIRPORT_BY_CODE[r.from];
  const b = AIRPORT_BY_CODE[r.to];
  return pageMetadata({
    title: `${a.city} to ${b.city} flights: cheapest days and fares`,
    description: `Compare ${a.city} (${r.from}) to ${b.city} (${r.to}) flight fares, see the cheapest days this month and book with ${BRAND.name}, Secunderabad. Taxes included.`,
    path: routePath(r.from, r.to),
  });
}

export default async function RoutePage({ params }: P) {
  const r = parseRouteSlug((await params).route);
  if (!r) notFound();
  const from = AIRPORT_BY_CODE[r.from];
  const to = AIRPORT_BY_CODE[r.to];
  const today = toDay(new Date());
  // Only fares already seen in searches: this page never calls the supplier.
  const days = await fareCalendar({ from: r.from, to: r.to, cabin: "ECONOMY" }, toDay(addDays(new Date(), 1)), 45, { channel: "B2C" }).catch(() => []);
  const priced = days.flatMap((d) => (d.price !== null ? [{ date: d.date, airline: d.airline, price: d.price }] : []));
  const cheapest = [...priced].sort((x, y) => x.price - y.price).slice(0, 8).sort((x, y) => x.date.localeCompare(y.date));
  const low = priced.length ? Math.min(...priced.map((d) => d.price)) : null;
  const airlines = [...new Set(priced.map((d) => d.airline).filter(Boolean) as string[])].map((c) => AIRLINE_BY_CODE[c]?.name ?? c);
  const search = (date: string) => flightSearchUrl({ from: r.from, to: r.to, date, pax: { adults: 1, children: 0, infants: 0 }, cabin: "ECONOMY" });
  const fees = await feeNote("FLIGHT", "B2C");
  const stay = CITIES.find((c) => c.name === to.city);
  const others = POPULAR_ROUTES.filter(([a, b]) => !(a === r.from && b === r.to)).slice(0, 12);

  return (
    <div className="pb-10">
      <JsonLd data={breadcrumbSchema([["Flights", "/flights"], [`${from.city} to ${to.city} flights`, routePath(r.from, r.to)]])} />
      <section className="hero-mesh pb-10 pt-8 text-white sm:pt-12">
        <div className="container-page relative">
          <MaxiBanner pose="flying" desktop="lg:-top-4 lg:h-28" />
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-accent-300">Flights</p>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">{from.city} to {to.city} flights</h1>
          <p className="mt-2 max-w-2xl text-white/80">
            {from.name} ({r.from}) to {to.name} ({r.to}).{low ? ` Recent fares from ${money(low)} one way.` : ""}
          </p>
          <div className="mt-6 rounded-2xl bg-white p-3 text-ink-900 shadow-lift sm:p-4">
            <FlightSearchForm initial={{ from: r.from, to: r.to, date: toDay(addDays(new Date(), 7)) }} />
          </div>
        </div>
      </section>

      <div className="container-page mt-8 grid gap-6 lg:grid-cols-[1fr_320px]">
        <section className="rounded-2xl border border-ink-100 bg-white p-5 shadow-soft">
          <h2 className="font-bold text-ink-900">Cheapest days to fly</h2>
          {cheapest.length ? (
            <>
              <ul className="mt-4 grid gap-2 sm:grid-cols-2">
                {cheapest.map((d) => (
                  <li key={d.date}>
                    <Link href={search(d.date)} className="flex min-h-12 items-center justify-between rounded-xl border border-ink-100 px-4 py-2 hover:border-brand-300 hover:bg-brand-50/40">
                      <span className="flex items-center gap-3">
                        {d.airline && <AirlineLogo code={d.airline} size={28} className="rounded-lg" />}
                        <span>
                        <span className="block text-sm font-semibold text-ink-900">{fmtDate(d.date)}</span>
                        {d.airline && <span className="block text-xs text-ink-500">{AIRLINE_BY_CODE[d.airline]?.name ?? d.airline}</span>}
                        </span>
                      </span>
                      <span className="text-sm font-extrabold text-brand-700">{money(d.price)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs text-ink-500">One adult, one way, economy, from fares seen in recent searches. {fees}. Prices change; you see the live fare when you search.</p>
            </>
          ) : (
            <p className="mt-3 text-sm text-ink-600">
              Search a date above to see live fares. Or{" "}
              <Link href={search(toDay(addDays(new Date(), 7)))} className="font-semibold text-brand-700 hover:underline">see flights a week from today</Link>.
            </p>
          )}
          {airlines.length > 0 && <p className="mt-4 text-sm text-ink-600">Airlines seen on this route: {airlines.join(", ")}.</p>}
        </section>

        <aside className="space-y-4">
          <Link href={routePath(r.to, r.from)} className="flex items-center gap-3 rounded-2xl border border-ink-100 bg-white p-4 text-sm font-semibold text-ink-800 shadow-soft hover:border-brand-300">
            <Plane className="h-4 w-4 -scale-x-100 text-brand-600" aria-hidden /> {to.city} to {from.city} flights <ArrowRight className="ml-auto h-4 w-4 text-ink-400" />
          </Link>
          {stay && (
            <Link href={cityPath(stay.code)} className="flex items-center gap-3 rounded-2xl border border-ink-100 bg-white p-4 text-sm font-semibold text-ink-800 shadow-soft hover:border-brand-300">
              <BedDouble className="h-4 w-4 text-brand-600" aria-hidden /> Hotels in {stay.name} <ArrowRight className="ml-auto h-4 w-4 text-ink-400" />
            </Link>
          )}
          <div className="rounded-2xl border border-ink-100 bg-white p-4 text-sm text-ink-600 shadow-soft">
            <p className="font-bold text-ink-900">Book with a real travel desk</p>
            <p className="mt-1">Call {BRAND.phone} ({BRAND.hoursShort}) or visit us in Ramgopalpet, Secunderabad.</p>
          </div>
        </aside>
      </div>

      <section className="container-page mt-8">
        <h2 className="text-sm font-bold uppercase tracking-[0.14em] text-ink-400">Popular routes</h2>
        <ul className="mt-3 flex flex-wrap gap-2">
          {others.map(([a, b]) => (
            <li key={`${a}${b}`}>
              <Link href={routePath(a, b)} className="inline-flex min-h-9 items-center rounded-full border border-ink-200 bg-white px-3 text-xs font-semibold text-ink-700 hover:border-brand-300">
                {AIRPORT_BY_CODE[a].city} → {AIRPORT_BY_CODE[b].city}
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <p className="container-page mt-6 text-xs text-ink-400">Fares on this page updated {fmtDate(today)}.</p>
    </div>
  );
}
