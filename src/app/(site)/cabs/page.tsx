import { searchError } from "@/lib/search/friendly";
import { currentVisitor, takeLiveSearch } from "@/lib/search/limit";
import type { Metadata } from "next";
import { pageMetadata } from "@/lib/site/seo";
import { Car, Check, Clock, Fuel, Luggage, MapPin, Plane, Route, Star, Timer, Users, X, BadgeCheck, CalendarDays } from "lucide-react";
import { CabSearchForm } from "@/components/search/cab-search-form";
import { ProductHero, ResultsBar } from "@/components/booking/product-hero";
import { CabArt, CAB_LABEL, CAB_TINT, TRIP_LABEL } from "@/components/cabs/cab-art";
import { StartBookingButton } from "@/components/checkout/start-booking-button";
import { EmptyState, LinkButton } from "@/components/ui";
import { Maxi } from "@/components/maxi";
import { cabs, type CabOption, type CabSearch } from "@/lib/providers";
import { DateNotice } from "@/components/search/date-notice";
import { get, parseCabSearch } from "@/lib/search-params";
import { feeNote, priceList } from "@/lib/pricing";
import { cityOfPlace } from "@/lib/city-names";
import { currentActor } from "@/app/actions/booking";
import { track } from "@/lib/funnel";
import { placeName } from "@/lib/booking/service";
import { cn, fmtDate, minutesToDuration, money } from "@/lib/format";

type SP = Promise<Record<string, string | string[] | undefined>>;
export const metadata: Metadata = pageMetadata({ title: "Cabs & airport transfers", description: "Book airport transfers, outstation trips and local hourly cabs in Hyderabad and across India, from cab partners, with the fare fixed when you book.", path: "/cabs" });

const place = (s?: string) => {
  if (!s) return "";
  const n = placeName(s.toUpperCase());
  return n === s.toUpperCase() ? s : n;
};

export default async function CabsPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const q = parseCabSearch(sp);
  if (!q) return <Landing />;

  let list: CabOption[] = [];
  let error: string | null = null;
  try {
    takeLiveSearch(await currentVisitor());
    list = await cabs().search(q);
  } catch (e) {
    error = searchError(e, "We couldn't get cab fares just now. Please try again in a moment.");
  }
  const actor = await currentActor();
  const prices = await priceList(
    list,
    (c) => c.total,
    // The same place the booking is priced by, so the fare here is the fare at checkout.
    (c) => ({ product: "CAB", channel: actor.channel, companyId: actor.companyId, city: cityOfPlace(c.pickup ?? q.from) }),
  );
  const items = list.map((c, i) => ({ c, price: prices[i] })).sort((a, b) => a.price - b.price);
  const fees = await feeNote("CAB", actor.channel);
  const route = `${place(q.from)}${q.to ? ` → ${place(q.to)}` : ""}`;
  if (!error) await track({ product: "CAB", stage: "RESULTS", search: q, searchLabel: `${TRIP_LABEL[q.tripType]} · ${route} · ${fmtDate(q.date)} ${q.time}`, userId: actor.userId, detail: `${items.length} results` });
  const first = items[0]?.c;
  const searchJson = JSON.stringify(q);

  return (
    <div className="min-h-dvh bg-ink-50 pb-16">
      <ResultsBar>
        <CabSearchForm initial={q} compact />
      </ResultsBar>
      <div className="container-page py-6 sm:py-8">
        <DateNotice asked={get(sp, "date")} used={q.date} what="pickup" />
        {error || !items.length ? (
          <EmptyState art={<Maxi pose={error ? "sorry" : "searching"} className="h-28" />} title="No cabs available" body={error ?? "Try a different pickup time or trip type."} action={<LinkButton href="/cabs" variant="secondary">New search</LinkButton>} />
        ) : (
          <>
            <p className="mb-3 text-sm font-medium text-ink-600">{fees}</p>
            <TripSummary q={q} route={route} km={first?.distanceKm} min={first?.durationMin} />
            <ul className="mt-5 space-y-4">
              {items.map(({ c, price }, i) => (
                <li key={c.id} className="animate-fade-up" style={{ animationDelay: `${i * 40}ms` }}>
                  <CabCard c={c} price={price} searchJson={searchJson} cheapest={i === 0} />
                </li>
              ))}
            </ul>
            <p className="mt-6 text-center text-xs text-ink-500">Fares are for the whole trip{q.tripType === "ROUND" ? " (both ways)" : ""}. What each fare includes is listed on the cab.</p>
          </>
        )}
      </div>
    </div>
  );
}

function TripSummary({ q, route, km, min }: { q: CabSearch; route: string; km?: number; min?: number }) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-ink-100 bg-white p-4 shadow-soft sm:flex-row sm:items-center sm:justify-between sm:p-5">
      <div className="flex min-w-0 items-center gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600">{q.tripType === "AIRPORT" ? <Plane className="h-5 w-5" /> : q.tripType === "HOURLY" ? <Timer className="h-5 w-5" /> : <Route className="h-5 w-5" />}</span>
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-accent-600">{TRIP_LABEL[q.tripType]}</p>
          <h1 className="break-words text-lg font-extrabold leading-snug text-ink-900">{route}</h1>
        </div>
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-600">
        <span className="flex items-center gap-1.5"><CalendarDays className="h-4 w-4 text-ink-400" /> {fmtDate(q.date)}, {q.time}{q.returnDate ? ` – ${fmtDate(q.returnDate)}, ${q.returnTime}` : ""}</span>
        <span className="flex items-center gap-1.5"><Users className="h-4 w-4 text-ink-400" /> {q.pax ?? 1} passenger{(q.pax ?? 1) > 1 ? "s" : ""}</span>
        {q.tripType === "HOURLY" ? (
          <span className="flex items-center gap-1.5"><Clock className="h-4 w-4 text-ink-400" /> {q.hours} hrs</span>
        ) : (
          km != null && (
            <span className="flex items-center gap-1.5"><MapPin className="h-4 w-4 text-ink-400" /> ~{km} km{min ? ` · ${minutesToDuration(min)}` : ""}</span>
          )
        )}
      </div>
    </div>
  );
}

function CabCard({ c, price, searchJson, cheapest }: { c: CabOption; price: number; searchJson: string; cheapest: boolean }) {
  const title = c.label || CAB_LABEL[c.category];
  const refundable = c.freeCancelHours >= 0;
  return (
    <article className="overflow-hidden rounded-2xl border border-ink-100 bg-white shadow-soft transition hover:shadow-lift">
      <div className="grid md:grid-cols-[220px_1fr_200px]">
        <div className={cn("relative flex items-center justify-center bg-gradient-to-br p-5", CAB_TINT[c.category])}>
          {cheapest && <span className="absolute left-3 top-3 rounded-full bg-accent-500 px-2.5 py-0.5 text-[11px] font-bold text-white">Lowest price</span>}
          {c.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={c.image} alt={`${title}: ${c.model}`} loading="lazy" className="h-28 w-auto max-w-full object-contain md:h-32" />
          ) : (
            <CabArt category={c.category} className="h-auto w-44 md:w-full" />
          )}
        </div>
        <div className="min-w-0 p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-bold text-ink-900">{title}</h2>
            {c.rating != null && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-1.5 py-0.5 text-xs font-bold text-white tabular">
                <Star className="h-3 w-3 fill-current" /> {c.rating.toFixed(1)}
              </span>
            )}
          </div>
          <p className="text-sm text-ink-500">{c.model}</p>
          <ul className="mt-3 flex flex-wrap gap-2 text-xs font-medium text-ink-700">
            <li className="flex items-center gap-1.5 rounded-full bg-ink-50 px-2.5 py-1"><Users className="h-3.5 w-3.5 text-ink-400" /> {c.seats} seats</li>
            <li className="flex items-center gap-1.5 rounded-full bg-ink-50 px-2.5 py-1"><Luggage className="h-3.5 w-3.5 text-ink-400" /> {c.bags} bag{c.bags > 1 ? "s" : ""}</li>
            {c.fuel && <li className="flex items-center gap-1.5 rounded-full bg-ink-50 px-2.5 py-1"><Fuel className="h-3.5 w-3.5 text-ink-400" /> {c.fuel}</li>}
            {c.waitingTime && <li className="flex items-center gap-1.5 rounded-full bg-ink-50 px-2.5 py-1"><Timer className="h-3.5 w-3.5 text-ink-400" /> {c.waitingTime}</li>}
          </ul>
          {c.meetAndGreet && (
            <p className="mt-3 flex items-start gap-1.5 text-xs font-medium text-brand-700">
              <Plane className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {c.meetAndGreet}
            </p>
          )}
          <div className="mt-4 grid gap-3 text-xs sm:grid-cols-2">
            <div>
              <p className="mb-1 font-bold uppercase tracking-wide text-ink-500">Included</p>
              <ul className="space-y-1">
                {c.inclusions.slice(0, 5).map((x) => (
                  <li key={x} className="flex items-start gap-1.5 text-ink-700"><Check className="mt-px h-3.5 w-3.5 shrink-0 text-emerald-600" /> {x}</li>
                ))}
              </ul>
            </div>
            <div>
              <p className="mb-1 font-bold uppercase tracking-wide text-ink-500">Not included</p>
              <ul className="space-y-1">
                {c.exclusions.slice(0, 5).map((x) => (
                  <li key={x} className="flex items-start gap-1.5 text-ink-500"><X className="mt-px h-3.5 w-3.5 shrink-0 text-ink-400" /> {x}</li>
                ))}
              </ul>
            </div>
          </div>
          {!!c.terms?.length && (
            <details className="mt-3 text-xs text-ink-500">
              <summary className="cursor-pointer font-semibold text-ink-600 hover:text-ink-900">Ride policies</summary>
              <ul className="mt-1.5 list-disc space-y-1 pl-4">
                {c.terms.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </details>
          )}
          <p className="mt-3 text-xs text-ink-400">Supplied by {c.vendor}</p>
        </div>
        <div className="flex items-end justify-between gap-3 border-t border-dashed border-ink-200 p-4 sm:p-5 md:flex-col md:items-stretch md:justify-center md:border-l md:border-t-0">
          <div className="md:text-right">
            <p className="text-2xl font-extrabold tracking-tight text-ink-900 tabular">{money(price)}</p>
            <p className="text-xs text-ink-500">{c.returnFare ? "total for both ways" : "total fare"}</p>
            {refundable ? (
              <>
                <p className="mt-1.5 flex items-center gap-1 text-xs font-semibold text-emerald-700 md:justify-end">
                  <BadgeCheck className="h-3.5 w-3.5 shrink-0" /> Free cancellation
                </p>
                <p className="text-[11px] text-ink-500">{c.freeCancelHours > 0 ? `till ${c.freeCancelHours}h before pickup` : "until pickup"}</p>
              </>
            ) : (
              <p className="mt-1.5 text-xs font-semibold text-ink-500">Non-refundable</p>
            )}
          </div>
          <StartBookingButton fields={{ product: "CAB", search: searchJson, optionId: c.id }} className="w-32 md:w-full" pendingText="Booking…" ariaLabel={`Book ${title}`}>
            Book
          </StartBookingButton>
        </div>
      </div>
    </article>
  );
}

function Landing() {
  const kinds = [
    { icon: Plane, t: "Airport transfers", d: "Rides to and from the airport. Waiting time is listed on each cab.", c: "bg-brand-50 text-brand-600" },
    { icon: Route, t: "Outstation trips", d: "One-way and round trips between cities, at a fixed fare.", c: "bg-accent-50 text-accent-600" },
    { icon: Timer, t: "Local (hourly)", d: "Keep a car and driver for 4 to 12 hours in the city.", c: "bg-emerald-50 text-emerald-600" },
  ];
  return (
    <div className="min-h-dvh bg-ink-50 pb-20">
      <ProductHero
        maxi="main"
        eyebrow="Cabs & transfers"
        icon={<Car className="h-3.5 w-3.5" />}
        title={
          <>
            Reliable rides, <span className="text-accent-300">fixed fares</span>
          </>
        }
        sub="Airport transfers, outstation trips and local hourly rides from cab partners, with fares fixed when you book."
      >
        <CabSearchForm />
      </ProductHero>
      <section className="container-page relative -mt-10">
        <ul className="grid gap-4 sm:grid-cols-3">
          {kinds.map(({ icon: I, t, d, c }) => (
            <li key={t} className="rounded-2xl border border-ink-100 bg-white p-5 shadow-soft">
              <span className={cn("grid h-11 w-11 place-items-center rounded-xl", c)}>
                <I className="h-5 w-5" />
              </span>
              <h2 className="mt-3 font-bold text-ink-900">{t}</h2>
              <p className="mt-1 text-sm text-ink-500">{d}</p>
            </li>
          ))}
        </ul>
        <div className="mt-6 grid grid-cols-2 gap-3 rounded-3xl border border-ink-100 bg-white p-5 shadow-soft sm:grid-cols-5 sm:p-6">
          {(["HATCHBACK", "SEDAN", "SUV", "PREMIUM", "TEMPO"] as const).map((k) => (
            <div key={k} className={cn("rounded-2xl bg-gradient-to-br p-3 text-center", CAB_TINT[k])}>
              <CabArt category={k} className="mx-auto h-auto w-full max-w-36" />
              <p className="mt-1 text-sm font-bold text-ink-800">{CAB_LABEL[k]}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
