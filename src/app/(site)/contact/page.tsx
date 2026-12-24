import type { Metadata } from "next";
import { AtSign, Clock, Headset, Mail, MapPin, Navigation, Star } from "lucide-react";
import { BRAND, altEmailFor, telHref } from "@/lib/brand";
import { GrievanceBlock } from "@/components/legal/legal-page";
import { sellerDetails } from "@/lib/legal/seller";

export const metadata: Metadata = {
  title: "Contact us",
  description: `Visit or call ${BRAND.name} in Ramgopalpet, Secunderabad. Open ${BRAND.hours}.`,
};

export const dynamic = "force-dynamic";

function googleReviewUrl(): string | null {
  const u = process.env.GOOGLE_BUSINESS_URL?.trim();
  return u && /^https:\/\/(g\.page|maps\.app\.goo\.gl|(www\.)?google\.[a-z.]+|search\.google\.com)\//.test(u) ? u : null;
}

export default async function ContactPage() {
  const googleReview = googleReviewUrl();
  const s = await sellerDetails();
  const { phone, email } = s;
  const alt = altEmailFor(email);
  const rows: { icon: React.ReactNode; label: string; value: string; href?: string; external?: boolean }[] = [
    { icon: <Headset className="h-5 w-5" />, label: "Call us", value: phone, href: telHref(phone) },
    { icon: <Mail className="h-5 w-5" />, label: "Email", value: email, href: `mailto:${email}` },
    ...(alt ? [{ icon: <Mail className="h-5 w-5" />, label: "Also at", value: alt, href: `mailto:${alt}` }] : []),
    { icon: <Clock className="h-5 w-5" />, label: "Open", value: BRAND.hours },
    { icon: <AtSign className="h-5 w-5" />, label: "Instagram", value: BRAND.instagram.handle, href: BRAND.instagram.url, external: true },
  ];

  const ld = {
    "@context": "https://schema.org",
    "@type": "TravelAgency",
    name: BRAND.name,
    telephone: BRAND.phone.replace(/\s/g, ""),
    email,
    address: {
      "@type": "PostalAddress",
      streetAddress: "G-10, Golden Hawk Building, 1-8-208, Beside SBI, Jogani, Ramgopalpet",
      addressLocality: "Secunderabad",
      addressRegion: "Telangana",
      postalCode: "500003",
      addressCountry: "IN",
    },
    openingHoursSpecification: [{ "@type": "OpeningHoursSpecification", dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"], opens: "09:00", closes: "21:00" }],
    sameAs: [BRAND.instagram.url],
  };

  return (
    <div className="container-page max-w-4xl py-10 sm:py-14">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />
      <p className="text-xs font-bold uppercase tracking-[0.14em] text-brand-600">Contact us</p>
      <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-ink-900 sm:text-4xl">Talk to a real travel desk</h1>
      <p className="mt-3 max-w-2xl text-ink-600">
        {BRAND.name} is a travel agency in Secunderabad, Hyderabad. Call us, write to us or walk in for flights, hotels, holiday packages, bus tickets and visa help.
      </p>

      <div className="mt-8 grid gap-5 md:grid-cols-[1.1fr_1fr]">
        <section className="rounded-2xl border border-ink-100 bg-white p-6 shadow-soft">
          <h2 className="flex items-center gap-2 font-bold text-ink-900">
            <MapPin className="h-5 w-5 text-brand-600" aria-hidden /> Our office
          </h2>
          <address className="mt-3 not-italic leading-relaxed text-ink-700">
            <span className="font-semibold text-ink-900">{s.legalName}</span>
            {BRAND.address.map((l) => (
              <span key={l} className="block">{l}</span>
            ))}
            {s.registeredAddress && <span className="mt-2 block text-sm">Registered office: {s.registeredAddress}</span>}
          </address>
          <a href={BRAND.mapsUrl} target="_blank" rel="noopener noreferrer" className="mt-5 inline-flex h-11 items-center gap-2 rounded-xl bg-brand-600 px-4 text-sm font-semibold text-white hover:bg-brand-700">
            <Navigation className="h-4 w-4" aria-hidden /> Get directions
          </a>
          <p className="mt-5 flex items-center gap-1.5 text-sm text-ink-500">
            <Star className="h-4 w-4 fill-amber-400 text-amber-400" aria-hidden /> {BRAND.rating.value.toFixed(1)} on {BRAND.rating.source} from {BRAND.rating.count} reviews ({BRAND.rating.asOf})
          </p>
          {googleReview ? (
            <a href={googleReview} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-sm font-semibold text-brand-700 hover:underline">
              Review us on Google
            </a>
          ) : null}
        </section>

        <section className="rounded-2xl border border-ink-100 bg-white p-2 shadow-soft">
          <ul className="divide-y divide-ink-100">
            {rows.map((r) => {
              const body = (
                <>
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600">{r.icon}</span>
                  <span className="min-w-0">
                    <span className="block text-xs font-semibold uppercase tracking-wider text-ink-400">{r.label}</span>
                    <span className="block truncate font-semibold text-ink-900">{r.value}</span>
                  </span>
                </>
              );
              return (
                <li key={r.label}>
                  {r.href ? (
                    <a href={r.href} {...(r.external ? { target: "_blank", rel: "noopener noreferrer" } : {})} className="flex min-h-16 items-center gap-3 rounded-xl px-4 py-3 hover:bg-ink-50">
                      {body}
                    </a>
                  ) : (
                    <div className="flex min-h-16 items-center gap-3 px-4 py-3">{body}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      <section className="mt-5 rounded-2xl border border-ink-100 bg-white p-6 shadow-soft">
        <h2 className="font-bold text-ink-900">What we help with</h2>
        <ul className="mt-3 flex flex-wrap gap-2">
          {BRAND.services.map((x) => (
            <li key={x} className="rounded-full bg-ink-50 px-3 py-1.5 text-sm font-medium text-ink-700">{x}</li>
          ))}
        </ul>
        <p className="mt-4 text-sm text-ink-500">Booked online? Quote your booking reference when you call so we can find it quickly.</p>
      </section>

      <section id="grievance" className="mt-5 scroll-mt-24 rounded-2xl border border-ink-100 bg-white p-6 leading-relaxed text-ink-700 shadow-soft [&_a]:font-semibold [&_a]:text-brand-700">
        <h2 className="mb-3 font-bold text-ink-900">Complaints and grievances</h2>
        <GrievanceBlock s={s} />
      </section>
    </div>
  );
}
