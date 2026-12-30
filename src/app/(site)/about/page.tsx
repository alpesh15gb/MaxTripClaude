import type { Metadata } from "next";
import { pageMetadata } from "@/lib/site/seo";
import { OFFER, pageOff } from "@/lib/site/offer";
import Link from "next/link";
import { BedDouble, Car, Plane, ShieldCheck, Stamp, TreePalm } from "lucide-react";
import { ContactBlock, GrievanceBlock } from "@/components/legal/legal-page";
import { Maxi } from "@/components/maxi";
import { BRAND } from "@/lib/brand";
import { sellerDetails } from "@/lib/legal/seller";

export const metadata: Metadata = pageMetadata({ title: "About us", description: `${BRAND.name} is a travel agency in Ramgopalpet, Secunderabad. Who we are, what we book and how we make money.`, path: "/about" });

const BOOK = [
  { icon: Plane, t: "Flights", d: OFFER.international ? "Domestic and international, with the fare rules shown before you pay." : "Flights across India, with the fare rules shown before you pay.", href: "/flights" },
  { icon: BedDouble, t: "Hotels", d: "Rooms with their cancellation policy beside the price.", href: "/hotels" },
  { icon: Car, t: "Cabs", d: "Airport transfers, outstation trips and hourly rides.", href: "/cabs" },
  { icon: ShieldCheck, t: "Travel insurance", d: "TripSafe plans, issued by the insurer named on the policy.", href: "/insurance" },
  { icon: TreePalm, t: "Tour packages", d: "Planned by our desk around your dates and budget.", href: "/tours" },
  { icon: Stamp, t: "Visa help", d: "Document checks and help with the application.", href: "/visa" },
].filter((b) => !pageOff(b.href));

export default async function AboutPage() {
  const s = await sellerDetails();
  return (
    <div className="container-page max-w-4xl py-10 sm:py-14">
      <p className="text-xs font-bold uppercase tracking-[0.14em] text-brand-600">About us</p>
      <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-ink-900 sm:text-4xl">A travel agency you can walk into</h1>
      <div className="mt-4 max-w-2xl space-y-3 leading-relaxed text-ink-700">
        <p>
          MaxTravel is the website of {s.legalName === s.tradingName ? s.tradingName : `${s.legalName}, trading as ${s.tradingName}`}, a travel agency in Ramgopalpet, Secunderabad. You can book here yourself, or call us or visit the office and have our desk do it. We are open {s.hours}.
        </p>
        <p>We are an agent. {OFFER.insurance ? "The flight, stay, ride or cover is provided by the airline, hotel, cab operator or insurer you choose" : "The flight, stay or ride is provided by the airline, hotel or cab operator you choose"}, and we help you if something goes wrong with it.</p>
      </div>

      <h2 className="mt-10 text-xl font-bold text-ink-900">What you can book</h2>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2">
        {BOOK.map(({ icon: I, t, d, href }) => (
          <li key={href}>
            <Link href={href} className="flex h-full items-start gap-3 rounded-2xl border border-ink-100 bg-white p-4 shadow-soft hover:border-brand-300">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600"><I className="h-5 w-5" aria-hidden /></span>
              <span>
                <span className="block font-bold text-ink-900">{t}</span>
                <span className="block text-sm text-ink-600">{d}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>

      <section className="mt-10 flex items-center gap-5 rounded-3xl bg-brand-50 p-5 sm:gap-8 sm:p-8">
        <Maxi pose="hello" float className="h-28 shrink-0 sm:h-40" />
        <div>
          <h2 className="text-xl font-bold text-ink-900">Meet Maxi</h2>
          <p className="mt-2 max-w-md leading-relaxed text-ink-700">Our mascot is a folded orange paper plane. You will see Maxi around the site while you search, and when your booking is confirmed.</p>
        </div>
      </section>

      <h2 className="mt-10 text-xl font-bold text-ink-900">How we make money</h2>
      <p className="mt-3 max-w-2xl leading-relaxed text-ink-700">
        We earn from our service charge, which is part of the price you see, and from a booking fee that is listed separately before you pay. The current fees are on <Link href="/fees" className="font-semibold text-brand-700">Pricing and fees</Link>, and what you get back when you cancel is in <Link href="/refund-policy" className="font-semibold text-brand-700">Cancellation and refunds</Link>.
      </p>

      <div className="mt-10 grid gap-6 leading-relaxed text-ink-700 sm:grid-cols-2 [&_a]:font-semibold [&_a]:text-brand-700">
        <section>
          <h2 className="mb-3 text-xl font-bold text-ink-900">Our office</h2>
          <ContactBlock s={s} />
        </section>
        <section>
          <h2 className="mb-3 text-xl font-bold text-ink-900">Complaints</h2>
          <GrievanceBlock s={s} />
        </section>
      </div>
    </div>
  );
}
