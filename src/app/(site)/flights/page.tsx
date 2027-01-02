import { searchError } from "@/lib/search/friendly";
import { pageMetadata } from "@/lib/site/seo";
import { parseRouteSlug, routePath, routeSlug } from "@/lib/site/routes";
import { currentVisitor, takeBackground } from "@/lib/search/limit";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { FlightSearchForm } from "@/components/search/flight-search-form";
import { DateStrip, DateStripSkeleton } from "@/components/flights/date-strip";
import { FlightResults } from "@/components/flights/flight-results";
import { toView, type VFlight } from "@/components/flights/model";
import { PopularRoutes } from "@/components/flights/popular-routes";
import { Alert, EmptyState, LinkButton } from "@/components/ui";
import { Maxi, MaxiBanner } from "@/components/maxi";
import { currentActor } from "@/app/actions/booking";
import { fmtDate } from "@/lib/format";
import { track } from "@/lib/funnel";
import { feeNote, priceList } from "@/lib/pricing";
import { searchLegs, tripRoute, type FareOption, type FlightOption, type FlightSearch } from "@/lib/providers";
import { recordRouteDemand, searchFlights, warmNeighbourDates } from "@/lib/search/flights";
import { SearchProgress } from "@/components/search/search-progress";
import { FlightJourney } from "@/components/search/search-scene";
import { DestinationScene } from "@/components/search/destination-scene";
import { PriceFreshness } from "@/components/search/price-freshness";
import { ResultsSkeleton } from "@/components/flights/results-skeleton";
import { OFFER } from "@/lib/site/offer";
import { airportOf } from "@/lib/airports";
import { isDomestic } from "@/lib/providers/mock/data";
import { parseFlightSearch } from "@/lib/flight-search-params";
import { DateNotice } from "@/components/search/date-notice";
import { flightSearchUrl, get } from "@/lib/search-params";

type SP = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({ searchParams }: { searchParams: SP }): Promise<Metadata> {
  const q = parseFlightSearch(await searchParams);
  if (!q)
    return pageMetadata({
      title: "Cheap flights, live fares",
      description: `Search ${OFFER.international ? "domestic and international" : "domestic"} flights from Hyderabad and across India. Live fares from all major airlines, taxes included, e-tickets by email.`,
      path: "/flights",
    });
  if (q.legs) return { title: `Multi-city flights: ${tripTitle(q)}`, robots: { index: false } };
  // A search result page points search engines to the route's own page.
  const route = parseRouteSlug(routeSlug(q.from, q.to));
  return { title: `${airportOf(q.from)?.city ?? q.from} to ${airportOf(q.to)?.city ?? q.to} flights`, ...(route ? { alternates: { canonical: routePath(q.from, q.to) } } : {}) };
}

const cityOf = (code: string) => airportOf(code)?.city ?? code;

/** "Delhi → Mumbai → Goa" */
const tripTitle = (q: FlightSearch) => tripRoute(searchLegs(q), cityOf);

export default async function FlightsPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const q = parseFlightSearch(sp);
  if (!q) return <FlightsLanding problem={linkProblem(sp)} />;
  const fresh = sp.fresh === "1";

  const A = airportOf(q.from);
  const B = airportOf(q.to);
  const pax = q.pax.adults + q.pax.children + q.pax.infants;

  // The page shell (search bar, title) goes out at once; results stream in when the supplier answers,
  // which is instant when the search is cached or was prefetched while the shopper filled the form.
  return (
    <div>
      <div className="border-b border-ink-100 bg-white">
        <div className="container-page py-3">
          <FlightSearchForm initial={q} places={[A, B].filter((a) => !!a)} compact />
        </div>
      </div>

      <div className="container-page pt-5">
        <DateNotice asked={get(sp, "date")} used={q.date} what="travel" />
        <h1 className="text-xl font-extrabold tracking-tight text-ink-900 sm:text-2xl">
          {q.legs ? tripTitle(q) : (
            <>
              {A?.city ?? q.from} <span className="text-ink-400">{q.returnDate ? "⇄" : "→"}</span> {B?.city ?? q.to}
            </>
          )}
        </h1>
        <p className="mt-0.5 text-sm text-ink-500">
          {fmtDate(q.date)}
          {q.returnDate ? ` – ${fmtDate(q.returnDate)}` : q.legs ? ` – ${fmtDate(q.legs.at(-1)!.date)}` : ""} · {pax} traveller{pax > 1 ? "s" : ""}
        </p>
        <Suspense key={flightSearchUrl(q) + (fresh ? "#fresh" : "")} fallback={<FlightSearchProgress q={q} />}>
          <FlightResultsSection q={q} fresh={fresh} />
        </Suspense>
      </div>
    </div>
  );
}

async function FlightResultsSection({ q, fresh }: { q: FlightSearch; fresh: boolean }) {
  const short = (d: string) => fmtDate(d, { day: "numeric", month: "short" });
  const lastDate = q.returnDate ?? q.legs?.at(-1)?.date;
  const label = `${searchLegs(q).map((l) => `${l.from} → ${l.to}`).join(", ")} · ${short(q.date)}${lastDate ? ` – ${short(lastDate)}` : ""}`;
  const domestic = searchLegs(q).every((l) => isDomestic(l.from, l.to));
  let error: string | null = null;
  let onward: VFlight[] = [];
  let ret: VFlight[] = [];
  let legs: VFlight[][] = [];
  let at = Date.now();
  let stale = false;
  let fees: string | undefined;
  try {
    const visitor = await currentVisitor();
    const [res, actor] = await Promise.all([searchFlights(q, { fresh, visitor }), currentActor()]);
    at = res.at;
    stale = res.source === "stale";
    // Learn which routes shoppers search (keeps the popular ones ready) and fill the date strip.
    // Only for a real new search, and only as much as one visitor may set off.
    if (res.source === "live") {
      void recordRouteDemand(q, visitor);
      if (takeBackground(visitor)) warmNeighbourDates(q, visitor);
    }
    fees = await feeNote("FLIGHT", actor.channel);
    const price = async (list: FlightOption[], from: string, to: string) => {
      const fares = list.flatMap((o) => o.fares.map((f) => ({ o, f })));
      const sell = await priceList(
        fares,
        (x) => x.f.total,
        (x) => ({
          product: "FLIGHT",
          channel: actor.channel,
          companyId: actor.companyId,
          airline: x.o.segments[0]?.airline,
          origin: from,
          destination: to,
          cabin: q.cabin,
          domestic,
        }),
      );
      const map = new Map<FareOption, number>(fares.map((x, i) => [x.f, sell[i]]));
      return list.map((o) => toView(o, (f) => map.get(f) ?? f.total));
    };
    [onward, ret] = await Promise.all([price(res.value.onward, q.from, q.to), price(res.value.return, q.to, q.from)]);
    legs = await Promise.all((res.value.legs ?? []).map((list, i) => price(list, q.legs![i].from, q.legs![i].to)));
    await track({ product: "FLIGHT", stage: "SEARCH", search: q, searchLabel: label, userId: actor.userId });
    await track({ product: "FLIGHT", stage: "RESULTS", search: q, searchLabel: label, detail: `${onward.length + legs.flat().length} flights` });
  } catch (e) {
    error = searchError(e, "We couldn't load flights right now. Please try again in a moment.");
  }

  const cheapest = onward.length ? Math.min(...onward.map((o) => o.price)) : null;
  const refreshHref = `${flightSearchUrl(q)}&fresh=1`;

  if (error) {
    return (
      <div className="mt-6">
        <EmptyState
          art={<Maxi pose="sorry" className="h-28" />}
          title="No flights to show"
          body={error}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <LinkButton href={refreshHref}>Try again</LinkButton>
              <LinkButton href="/flights" variant="outline">New search</LinkButton>
            </div>
          }
        />
      </div>
    );
  }

  return (
    <>
      <PriceFreshness
        at={at}
        count={onward.length + ret.length + legs.flat().length}
        refreshHref={refreshHref}
        feeNote={fees}
        watch={stale ? { kind: "flight", q: flightSearchUrl(q).split("?")[1] } : undefined}
      />
      {!q.legs && (
        <Suspense fallback={<DateStripSkeleton />}>
          <DateStrip q={q} currentMin={cheapest} />
        </Suspense>
      )}
      {(onward.length === 0 && !legs.length) || (q.returnDate && ret.length === 0 && !onward.some((o) => o.back)) ? (
        <div className="mt-6 space-y-4">
          {q.directOnly && (
            <Alert tone="info" title="No non-stop flights on this date">
              Pick another date above, or{" "}
              <Link href={flightSearchUrl({ ...q, directOnly: undefined })} className="font-bold underline underline-offset-2">
                include flights with stops
              </Link>
              .
            </Alert>
          )}
          <EmptyState
            art={<Maxi pose="searching" className="h-28" />}
            title="No flights on this route for your dates"
            body={q.legs ? "Change a date or an airport above. Every flight of the trip needs to be available." : "Try a nearby date from the strip above, or change your airports."}
          />
        </div>
      ) : (
        <FlightResults
          q={q}
          onward={onward}
          ret={ret}
          legs={legs}
          legTitles={q.legs?.map((l) => `${cityOf(l.from)} → ${cityOf(l.to)}`)}
          cities={{ from: cityOf(q.from), to: cityOf(q.to) }}
        />
      )}
    </>
  );
}

function FlightSearchProgress({ q }: { q: FlightSearch }) {
  const A = airportOf(q.from)?.city ?? q.from;
  const B = airportOf(q.to)?.city ?? q.to;
  return (
    <div className="mt-4">
      <SearchProgress
        steps={[`Searching flights from ${A} to ${B}`, "Checking IndiGo, Air India, Akasa Air and more", "Comparing fares and baggage", "Sorting the best options for you"]}
      >
        <DestinationScene to={q.to} />
        <FlightJourney from={q.from} to={q.to} fromCity={A} toCity={B} roundTrip={!!q.returnDate} />
      </SearchProgress>
      <ResultsSkeleton />
    </div>
  );
}

/** Why a search link couldn't be used, so a wrong one isn't quietly swapped for an empty form. */
function linkProblem(sp: Record<string, string | string[] | undefined>) {
  const [from, to] = [get(sp, "from")?.toUpperCase(), get(sp, "to")?.toUpperCase()];
  if (!from || !to) return null;
  if (from === to) return "The departure and arrival airports are the same. Pick two different ones.";
  return "We couldn't find flights for the airports in this link. Pick them again below.";
}

function FlightsLanding({ problem }: { problem: string | null }) {
  return (
    <div>
      <section className="hero-mesh pb-28 pt-10 text-white sm:pt-14">
        <div className="container-page relative">
          <MaxiBanner pose="flying" />
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-accent-300">Flights</p>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">{OFFER.international ? "Search airlines in India and abroad in one go" : "Search flights across India in one go"}</h1>
          <p className="mt-2 max-w-xl text-white/75">Live fares, clear baggage rules and the final price before you pay.</p>
        </div>
      </section>
      <div className="container-page -mt-20">
        <div className="rounded-3xl bg-white p-4 shadow-lift sm:p-6">
          {problem && <Alert tone="warning" className="mb-4">{problem}</Alert>}
          <FlightSearchForm />
        </div>
        <PopularRoutes />
      </div>
    </div>
  );
}

