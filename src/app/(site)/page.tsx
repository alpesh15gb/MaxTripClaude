import { gatewayName } from "@/lib/payments/names";
import { paymentMode } from "@/lib/payments/real-money";
import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  BadgePercent,
  BriefcaseBusiness,
  Headset,
  Lock,
  Plane,
  ReceiptText,
  Sparkles,
  Stamp,
  Star,
  TreePalm,
  Wallet,
  Zap,
} from "lucide-react";
import { DestinationImage } from "@/components/destination-image";
import { SearchTabs } from "@/components/search/search-tabs";
import { CopyCode } from "@/components/site/copy-code";
import { SectionTitle } from "@/components/ui";
import { Maxi } from "@/components/maxi";
import { db } from "@/lib/db";
import { addDays, fmtDate, money, toDay } from "@/lib/format";
import { supplierMode } from "@/lib/providers";
import { cachedCalendar, searchFlights } from "@/lib/search/flights";
import { SearchLink } from "@/components/search/prefetch-link";
import { airportOf } from "@/lib/airports";
import { CITIES, isDomestic, sellsCity, sellsRoute } from "@/lib/providers/mock/data";
import { feeNote, priceList } from "@/lib/pricing";
import { OFFER, listOf, pageOff, SELF_CANCEL } from "@/lib/site/offer";
import { BRAND } from "@/lib/brand";
import { flightSearchUrl, hotelSearchUrl } from "@/lib/search-params";
import { currentActor } from "@/app/actions/booking";
import { JsonLd } from "@/components/site/json-ld";
import { pageMetadata, travelAgencySchema, websiteSchema } from "@/lib/site/seo";
import type { Metadata } from "next";

export const metadata: Metadata = pageMetadata({
  title: "MaxTravel · Flights, Hotels, Cabs & Holidays from Hyderabad",
  absoluteTitle: true,
  description: `Book ${listOf(["flights", "hotels", "cabs", OFFER.insurance && "travel insurance", "holidays"])} with Max Travel, a real travel desk in Secunderabad, Hyderabad. Taxes included, fees shown upfront.`,
  path: "/",
});

export const dynamic = "force-dynamic";

const ALL_ROUTES: [string, string][] = [
  ["DEL", "BOM"],
  ["BOM", "GOI"],
  ["BLR", "DEL"],
  ["DEL", "DXB"],
  ["HYD", "BLR"],
  ["MAA", "DEL"],
  ["BOM", "SIN"],
  ["CCU", "BLR"],
  // These two fill in when trips abroad are off.
  ["HYD", "DEL"],
  ["HYD", "BOM"],
];
const ROUTES = ALL_ROUTES.filter(([a, b]) => sellsRoute(a, b)).slice(0, 8);

async function routeFares() {
  const date = toDay(addDays(new Date(), 7));
  const pax = { adults: 1, children: 0, infants: 0 };
  const actor = await currentActor();
  const live = supplierMode() !== "MOCK";
  const rows = await Promise.all(
    ROUTES.map(async ([from, to]) => {
      const q = { from, to, date, pax, cabin: "ECONOMY" as const };
      try {
        // Live: only fares already in the search cache (recent searches or the optional warm-up), so the
        // home page never waits on the supplier. Sandbox: search, it answers instantly.
        const best = live ? cachedCalendar(q, [date]).get(date)?.option : (await searchFlights(q)).value.onward[0];
        return best ? { from, to, date, net: best.fares[0].total, airline: best.segments[0].airline } : { from, to, date, net: null, airline: null };
      } catch {
        return { from, to, date, net: null, airline: null };
      }
    }),
  );
  const priced = rows.filter((r) => r.net != null);
  const prices = await priceList(
    priced,
    (r) => r.net!,
    (r) => ({ product: "FLIGHT", channel: actor.channel, companyId: actor.companyId, airline: r.airline ?? undefined, origin: r.from, destination: r.to, cabin: "ECONOMY", domestic: isDomestic(r.from, r.to) }),
  );
  // Routes with a fare to show come first.
  return rows.map((r) => ({ ...r, price: r.net != null ? prices[priced.indexOf(r)] : null })).sort((a, b) => Number(a.price == null) - Number(b.price == null));
}

async function offers() {
  const now = new Date();
  return db.promoCode
    .findMany({
      where: { active: true, showOnSite: true, validFrom: { lte: now }, OR: [{ validTo: null }, { validTo: { gte: now } }] },
      orderBy: { createdAt: "asc" },
      take: 8,
    })
    .then((list) => list.filter((p) => p.usageLimit == null || p.usedCount < p.usageLimit))
    .then((list) => list.filter((p) => OFFER.insurance || p.products !== "INSURANCE"))
    .catch(() => []);
}

const PRODUCT_NAME: Record<string, string> = { FLIGHT: "Flights", HOTEL: "Hotels", CAB: "Cabs", INSURANCE: "Insurance" };

const OFFER_STYLE = [
  "from-brand-600 to-brand-800",
  "from-accent-500 to-rose-600",
  "from-emerald-500 to-teal-700",
  "from-sky-500 to-indigo-600",
  "from-fuchsia-500 to-purple-700",
];

export default async function Home() {
  const [promos, routes, fees] = await Promise.all([offers(), routeFares(), currentActor().then((a) => feeNote("FLIGHT", a.channel))]);
  const inDate = toDay(addDays(new Date(), 14));
  const outDate = toDay(addDays(new Date(), 16));
  const destinations = [...CITIES.filter((c) => c.popular), ...CITIES.filter((c) => !c.popular)].filter((c) => sellsCity(c.code)).slice(0, 9);

  return (
    <>
      <JsonLd data={[travelAgencySchema(), websiteSchema()]} />
      {/* Hero */}
      <section className="hero-mesh relative overflow-hidden pb-44 pt-16 text-white sm:pb-48">
        <HeroDecor />
        <div className="container-page absolute inset-x-0 top-0">
          <Maxi pose="flying" eager float className="absolute right-4 top-[4.25rem] h-11 sm:right-8 sm:top-20 sm:h-16 lg:right-10 lg:h-28 xl:top-24 xl:h-44" />
        </div>
        <div className="container-page relative pt-12 sm:pt-16 lg:pt-20">
          <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold text-white/90 ring-1 ring-white/15 backdrop-blur">
            <Sparkles className="h-3.5 w-3.5 text-accent-300" aria-hidden />
            {["Flights", "Hotels", "Cabs", OFFER.insurance && "Insurance", "Holidays", OFFER.visa && "Visa"].filter(Boolean).join(" · ")}
          </p>
          <h1 className="mt-5 max-w-3xl text-4xl font-extrabold leading-[1.05] tracking-tight text-balance sm:text-5xl lg:text-6xl">
            Book flights, hotels &amp; cabs. <span className="bg-gradient-to-r from-accent-300 to-accent-500 bg-clip-text text-transparent">Clear prices.</span> Easy booking.
          </h1>
          <p className="mt-4 max-w-xl text-base text-white/75 sm:text-lg">
            {listOf(["Flights", "hotels", "cabs", OFFER.insurance && "travel insurance", "holidays"])} in one place, with taxes included and our booking fee shown upfront. Booked online or with our travel desk in Secunderabad, Hyderabad.
          </p>
        </div>
      </section>

      <div className="container-page relative z-10 -mt-36 sm:-mt-40">
        <SearchTabs defaultTab="flights" className="animate-fade-up" />
        <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { icon: <Zap className="h-4 w-4" />, t: "E-tickets by email", s: "Usually within minutes" },
            { icon: <ReceiptText className="h-4 w-4" />, t: "No hidden charges", s: "Taxes & fees shown upfront" },
            { icon: <Lock className="h-4 w-4" />, t: "Secure payments", s: `Powered by ${gatewayName(paymentMode())}` },
            { icon: <Headset className="h-4 w-4" />, t: "Real travel desk", s: "Secunderabad, 9 AM–9 PM" },
          ].map((x) => (
            <li key={x.t} className="flex items-start gap-2.5 rounded-2xl bg-white/70 px-3 py-3 ring-1 ring-ink-100 sm:items-center sm:gap-3">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600 sm:h-9 sm:w-9">{x.icon}</span>
              <span className="min-w-0">
                <span className="block text-[13px] font-bold leading-snug text-ink-900 sm:truncate sm:text-sm">{x.t}</span>
                <span className="block text-[11px] leading-snug text-ink-500 sm:truncate sm:text-xs">{x.s}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>

      {/* Offers */}
      {promos.length > 0 && (
        <section className="container-page mt-16" aria-labelledby="offers">
          <SectionTitle eyebrow="Offers for you" title={<span id="offers">Save more on every trip</span>} sub="Copy a code and apply it at checkout." />
          <ul className="relative -mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-px-4 px-4 pb-3 scrollbar-none sm:-mx-6 sm:scroll-px-6 sm:px-6 lg:-mx-8 lg:scroll-px-8 lg:px-8">
            {promos.map((p, i) => (
              <li key={p.id} className="w-[78%] max-w-72 shrink-0 snap-start sm:w-64">
                <div className="flex h-full flex-col overflow-hidden rounded-2xl border border-ink-100 bg-white shadow-soft">
                  <div className={`relative bg-gradient-to-br ${OFFER_STYLE[i % OFFER_STYLE.length]} px-4 pb-4 pt-4 text-white`}>
                    <BadgePercent className="absolute right-3 top-3 h-12 w-12 text-white/15" aria-hidden />
                    <p className="text-[11px] font-bold uppercase tracking-wider text-white/75">{p.products.split(",").length >= 4 ? "All bookings" : p.products.split(",").filter((x) => x !== "INSURANCE" || OFFER.insurance).map((x) => PRODUCT_NAME[x] ?? x).join(" · ")}</p>
                    <p className="mt-1 text-lg font-extrabold leading-snug">{p.title}</p>
                  </div>
                  <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                    <p className="text-sm text-ink-500">{p.description}</p>
                    <CopyCode code={p.code} className="self-start" />
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Popular routes */}
      <section className="container-page mt-16" aria-labelledby="routes">
        <SectionTitle
          eyebrow="Flights"
          title={<span id="routes">Popular flight routes</span>}
          sub={routes.some((r) => r.price != null) ? `One-way fares for ${fmtDate(routes[0].date)}, one adult. ${fees}.` : "Tap a route to see next week's fares."}
          action={
            <Link href="/flights" className="hidden items-center gap-1 text-sm font-bold text-brand-700 hover:text-brand-800 sm:inline-flex">
              Search all flights <ArrowRight className="h-4 w-4" />
            </Link>
          }
        />
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {routes.map((r) => {
            const A = airportOf(r.from);
            const B = airportOf(r.to);
            return (
              <li key={r.from + r.to}>
                <SearchLink
                  kind="flight"
                  href={flightSearchUrl({ from: r.from, to: r.to, date: r.date, pax: { adults: 1, children: 0, infants: 0 }, cabin: "ECONOMY" })}
                  className="group flex items-center gap-4 rounded-2xl border border-ink-100 bg-white p-4 shadow-soft transition hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-lift"
                >
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600 transition group-hover:bg-brand-600 group-hover:text-white">
                    <Plane className="h-5 w-5" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-extrabold tracking-wide text-ink-900">
                      {r.from} <span className="font-medium text-ink-400">→</span> {r.to}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-ink-500">
                      {A?.city ?? r.from} to {B?.city ?? r.to}
                    </span>
                  </span>
                  <span className="text-right">
                    {r.price != null ? (
                      <>
                        <span className="block text-[11px] text-ink-400">from</span>
                        <span className="block text-sm font-extrabold text-ink-900 tabular">{money(r.price)}</span>
                      </>
                    ) : (
                      <span className="flex items-center gap-1 text-xs font-semibold text-brand-700">See fares <ArrowRight className="h-3.5 w-3.5" aria-hidden /></span>
                    )}
                  </span>
                </SearchLink>
              </li>
            );
          })}
        </ul>
      </section>

      {/* Destinations */}
      <section className="container-page mt-16" aria-labelledby="dest">
        <SectionTitle eyebrow="Stays" title={<span id="dest">Hotels by city</span>} sub="Pick a city to see rooms and prices." />
        <ul className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {destinations.map((c, i) => (
            <li key={c.code} className={i === 0 ? "col-span-2 row-span-2 lg:col-span-2" : ""}>
              <Link
                href={hotelSearchUrl({ city: c.code, checkIn: inDate, checkOut: outDate, rooms: [{ adults: 2, children: 0 }] })}
                className="group relative block h-full overflow-hidden rounded-2xl shadow-soft ring-1 ring-ink-100"
              >
                <div className={i === 0 ? "aspect-[4/3] h-full w-full sm:aspect-auto sm:min-h-[22rem]" : "aspect-[4/3]"}>
                  <DestinationImage code={c.code} art={c.art} name={c.name} sizes={i === 0 ? "(min-width: 1024px) 50vw, 100vw" : "(min-width: 1024px) 25vw, 50vw"} className="transition duration-500 group-hover:scale-105" />
                </div>
                <div className="absolute inset-0 bg-gradient-to-t from-ink-950/80 via-ink-950/10 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-3 text-white sm:p-4">
                  <p className={i === 0 ? "text-xl font-extrabold sm:text-3xl" : "text-base font-extrabold sm:text-lg"}>{c.name}</p>
                  <p className="truncate text-xs text-white/80 sm:text-sm">{c.tagline}</p>
                  {i === 0 && (
                    <span className="mt-3 inline-flex items-center gap-1 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-ink-900">
                      Explore stays <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  )}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {/* Holidays and visas (when offered): enquiry forms, the travel desk calls back */}
      <section className="container-page mt-16" aria-labelledby="desk">
        <SectionTitle eyebrow="Planned by our travel desk" title={<span id="desk">{OFFER.visa ? "Holidays and visas, sorted for you" : "Holidays, sorted for you"}</span>} sub="Tell us what you need in a minute. We call back with a plan and a price." />
        <div className={OFFER.visa ? "grid gap-4 sm:grid-cols-2" : "grid gap-4"}>
          {[
            { href: "/tours", icon: <TreePalm className="h-6 w-6" />, t: "Tour packages", s: `${OFFER.international ? "Dubai, Bali, Thailand, Kashmir, Kerala" : "Kashmir, Kerala, Goa, Himachal, Andaman"} and more, with flights, hotels and sightseeing in one plan.`, cta: "Plan my holiday", tone: "from-amber-500 to-rose-500" },
            { href: "/visa", icon: <Stamp className="h-6 w-6" />, t: "Visa help", s: "Tourist, business and family visit visas. We check your documents and help with the application.", cta: "Ask about a visa", tone: "from-brand-500 to-brand-800" },
          ].filter((c) => !pageOff(c.href)).map((c) => (
            <Link key={c.href} href={c.href} className="group flex items-start gap-4 rounded-2xl border border-ink-100 bg-white p-5 shadow-soft transition hover:-translate-y-0.5 hover:shadow-lift">
              <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br ${c.tone} text-white`}>{c.icon}</span>
              <span className="min-w-0">
                <span className="block text-lg font-extrabold text-ink-900">{c.t}</span>
                <span className="mt-1 block text-sm text-ink-500">{c.s}</span>
                <span className="mt-3 inline-flex items-center gap-1 text-sm font-bold text-brand-700 group-hover:text-brand-800">
                  {c.cta} <ArrowRight className="h-4 w-4" aria-hidden />
                </span>
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* Why */}
      <section className="container-page mt-16" aria-labelledby="why">
        <SectionTitle eyebrow="Why MaxTravel" title={<span id="why">Travel booking, minus the stress</span>} />
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { icon: <ReceiptText className="h-5 w-5" />, t: "No hidden charges", s: "Prices include taxes. Our booking fee is shown with the results and itemised before you pay." },
            { icon: <Zap className="h-5 w-5" />, t: "Checked before you pay", s: "We check the price and availability again at checkout, and show you any change first." },
            { icon: <BadgeCheck className="h-5 w-5" />, t: "Easy changes & refunds", s: `${SELF_CANCEL ? "Cancel or change from My trips" : "Call or email our desk to cancel or change"}. Refunds go back to your original payment method.` },
            { icon: <Headset className="h-5 w-5" />, t: "People you can call or visit", s: "Our desk in Ramgopalpet, Secunderabad picks up from 9 AM to 9 PM, all 7 days." },
          ].map((x) => (
            <li key={x.t} className="rounded-2xl border border-ink-100 bg-white p-6 shadow-soft">
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 text-white shadow-glow">{x.icon}</span>
              <p className="mt-4 text-base font-bold text-ink-900">{x.t}</p>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-500">{x.s}</p>
            </li>
          ))}
        </ul>
      </section>

      {/* Corporate */}
      <section className="container-page mt-16" aria-labelledby="corp">
        <div className="hero-mesh relative overflow-hidden rounded-3xl px-6 py-10 text-white sm:px-10 sm:py-12">
          <div className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-accent-500/25 blur-3xl" aria-hidden />
          <div className="relative grid items-center gap-8 lg:grid-cols-[1.3fr_1fr]">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-accent-200 ring-1 ring-white/15">
                <BriefcaseBusiness className="h-3.5 w-3.5" aria-hidden /> MaxTravel for Business
              </p>
              <h2 id="corp" className="mt-4 text-2xl font-extrabold tracking-tight sm:text-4xl">Corporate travel, approvals and bills in one place</h2>
              <p className="mt-3 max-w-xl text-white/75">Travel policies, approvals, a company wallet and an invoice for every booking. Your team books, you stay in control.</p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link href="/corporate/register" className="inline-flex h-12 items-center gap-2 rounded-xl bg-white px-5 text-sm font-bold text-ink-900 hover:bg-white/90">
                  Register your company <ArrowRight className="h-4 w-4" />
                </Link>
                <Link href="/corporate" className="inline-flex h-12 items-center rounded-xl px-5 text-sm font-bold text-white ring-1 ring-white/30 hover:bg-white/10">
                  Log in to the portal
                </Link>
              </div>
            </div>
            <ul className="grid grid-cols-2 gap-3">
              {[
                { icon: <BadgeCheck className="h-5 w-5" />, t: "Policy & approvals" },
                { icon: <Wallet className="h-5 w-5" />, t: "Company wallet & credit" },
                { icon: <ReceiptText className="h-5 w-5" />, t: "GST invoices" },
                { icon: <BadgePercent className="h-5 w-5" />, t: "Trip reports" },
              ].map((x) => (
                <li key={x.t} className="rounded-2xl bg-white/10 p-4 ring-1 ring-white/10 backdrop-blur">
                  <span className="text-accent-300">{x.icon}</span>
                  <p className="mt-2 text-sm font-bold">{x.t}</p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Trust row */}
      <section className="container-page mt-16" aria-label="MaxTravel in numbers">
        <ul className="grid grid-cols-2 divide-ink-100 rounded-3xl border border-ink-100 bg-white shadow-soft sm:grid-cols-4 sm:divide-x">
          {[
            // Facts only. The rating comes from brand.ts, with the number of reviews and when it was read.
            OFFER.insurance ? { v: "4-in-1", s: "Flights, hotels, cabs & insurance" } : { v: "3-in-1", s: "Flights, hotels & cabs" },
            { v: "₹0", s: "Hidden charges at checkout" },
            { v: "Invoice", s: "With every booking" },
            { v: `${BRAND.rating.value.toFixed(1)}★`, s: `Google rating from ${BRAND.rating.count} reviews, ${BRAND.rating.asOf}` },
          ].map((x) => (
            <li key={x.s} className="px-5 py-6 text-center">
              <p className="inline-flex items-center gap-1.5 text-2xl font-extrabold tracking-tight text-ink-900 sm:text-3xl">
                {x.v}
              </p>
              <p className="mt-1 text-xs font-medium text-ink-500 sm:text-sm">{x.s}</p>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function HeroDecor() {
  return (
    <svg className="pointer-events-none absolute inset-0 h-full w-full opacity-60" viewBox="0 0 1440 600" preserveAspectRatio="xMidYMid slice" aria-hidden>
      <defs>
        <linearGradient id="hero-arc" x1="0" x2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#ffa371" stopOpacity="0.8" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d="M760 470 C 980 160, 1220 120, 1460 220" fill="none" stroke="url(#hero-arc)" strokeWidth="2" strokeDasharray="2 10" strokeLinecap="round" />
      <path d="M640 560 C 900 330, 1180 300, 1460 380" fill="none" stroke="url(#hero-arc)" strokeWidth="1.5" strokeDasharray="2 12" strokeLinecap="round" opacity="0.6" />
      {Array.from({ length: 26 }).map((_, i) => (
        <circle key={i} cx={(i * 263) % 1440} cy={(i * 131) % 420} r={i % 3 ? 1.2 : 1.8} fill="#fff" opacity={0.25 + (i % 4) * 0.1} />
      ))}
    </svg>
  );
}
