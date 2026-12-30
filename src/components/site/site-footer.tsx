import { gatewayName } from "@/lib/payments/names";
import { paymentMode } from "@/lib/payments/real-money";
import Link from "next/link";
import { AtSign, Briefcase, Clock, Headset, Lock, Mail, MapPin } from "lucide-react";
import { Logo } from "@/components/logo";
import { OFFER, listOf, pageOff } from "@/lib/site/offer";
import { getSettings } from "@/lib/pricing";
import { BRAND, altEmailFor, telHref } from "@/lib/brand";
import { LEGAL_PAGES, legalFrom } from "@/lib/legal/seller";
import { analyticsId } from "@/lib/site/cookie-choice";
import { CookieSettingsButton } from "./cookie-consent";
import { POPULAR_ROUTES, routePath } from "@/lib/site/routes";
import { HOTEL_CITIES, cityPath } from "@/lib/site/cities";
import { AIRPORT_BY_CODE, CITY_BY_CODE } from "@/lib/providers/mock/data";

// Plain links to the route and city pages, so every page leads search engines (and shoppers) to them.
const POPULAR = [
  { title: "Popular flights", links: POPULAR_ROUTES.slice(0, 14).map(([a, b]) => [`${AIRPORT_BY_CODE[a].city} to ${AIRPORT_BY_CODE[b].city}`, routePath(a, b)] as const) },
  { title: "Hotels by city", links: HOTEL_CITIES.slice(0, 12).map((c) => [`Hotels in ${CITY_BY_CODE[c].name}`, cityPath(c)] as const) },
];

const COLS = [
  { title: "Book", links: [["Flights", "/flights"], ["Hotels", "/hotels"], ["Cabs", "/cabs"], ["Travel insurance", "/insurance"], ["Tour packages", "/tours"], ["Visa help", "/visa"]] },
  { title: "Your account", links: [["My trips", "/trips"], ["Account", "/account"], ["Log in", "/login"], ["About us", "/about"], ["Contact us", "/contact"]] },
  { title: "Business", links: [["Corporate travel", "/corporate"], ["Register your company", "/corporate/register"], ["Corporate login", "/corporate/login"]] },
] as const;

export async function SiteFooter() {
  const s = await getSettings().catch(() => ({}) as Record<string, string>);
  const phone = s["brand.supportPhone"] ?? BRAND.phone;
  const email = s["brand.supportEmail"] ?? BRAND.email;
  const alt = altEmailFor(email);
  const legal = legalFrom(s);
  return (
    <footer className="mt-16 border-t border-ink-100 bg-white">
      <div className="container-page grid grid-cols-2 gap-x-6 gap-y-10 py-12 md:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div className="col-span-2 md:col-span-1">
          <Logo tagline />
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-ink-500">{listOf(["Flights", "hotels", "cabs", OFFER.insurance && "travel insurance"])} with clear prices, from a travel agency you can walk into in Secunderabad.</p>
          <div className="mt-5 space-y-2 text-sm">
            <a href={telHref(phone)} className="flex items-center gap-2.5 font-semibold text-ink-800 hover:text-brand-700">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-50 text-brand-600"><Headset className="h-4 w-4" aria-hidden /></span>
              {phone}
            </a>
            <a href={`mailto:${email}`} className="flex items-center gap-2.5 font-semibold text-ink-800 hover:text-brand-700">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-50 text-brand-600"><Mail className="h-4 w-4" aria-hidden /></span>
              {email}
            </a>
            {alt && (
              <a href={`mailto:${alt}`} className="flex items-center gap-2.5 font-semibold text-ink-800 hover:text-brand-700">
                <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-50 text-brand-600"><AtSign className="h-4 w-4" aria-hidden /></span>
                {alt}
              </a>
            )}
            <p className="flex items-center gap-2.5 text-ink-600">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-50 text-brand-600"><Clock className="h-4 w-4" aria-hidden /></span>
              {BRAND.hours}
            </p>
            <a href={BRAND.mapsUrl} target="_blank" rel="noopener noreferrer" className="flex items-start gap-2.5 text-ink-600 hover:text-brand-700">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-600"><MapPin className="h-4 w-4" aria-hidden /></span>
              <span className="pt-1.5 leading-snug">{BRAND.address.join(", ")}</span>
            </a>
            <a href={BRAND.instagram.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2.5 text-ink-600 hover:text-brand-700">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-50 text-brand-600"><AtSign className="h-4 w-4" aria-hidden /></span>
              Instagram {BRAND.instagram.handle}
            </a>
          </div>
        </div>
        {COLS.map((c) => (
          <div key={c.title} className={c.title === "Business" ? "col-span-2 md:col-span-1" : undefined}>
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-ink-400">{c.title}</p>
            <ul className="mt-4 space-y-2.5">
              {c.links.filter(([, href]) => !pageOff(href)).map(([label, href]) => (
                <li key={href}>
                  <Link href={href} className="text-sm font-medium text-ink-600 hover:text-brand-700">{label}</Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-ink-100">
        <div className="container-page grid gap-6 py-8 md:grid-cols-2">
          {POPULAR.map((g) => (
            <div key={g.title}>
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-ink-400">{g.title}</p>
              <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
                {g.links.map(([label, href]) => (
                  <li key={href}>
                    <Link href={href} className="text-xs font-medium text-ink-500 hover:text-brand-700">{label}</Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
      <div className="border-t border-ink-100">
        <nav aria-label="Policies" className="container-page flex flex-wrap gap-x-5 gap-y-2 pt-5 text-xs">
          {LEGAL_PAGES.map(([label, href]) => (
            <Link key={href} href={href} className="font-semibold text-ink-600 hover:text-brand-700">{label}</Link>
          ))}
          {analyticsId() && <CookieSettingsButton className="font-semibold text-ink-600 hover:text-brand-700" />}
        </nav>
        <div className="container-page flex flex-col gap-3 py-5 text-xs text-ink-500 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p>© {new Date().getFullYear()} {`${legal.legalName?.trim() && legal.legalName.trim() !== BRAND.name ? `${legal.legalName.trim()} (trading as ${BRAND.name.trim()})` : BRAND.name.trim()}, Secunderabad.`}{legal.address && ` Registered office: ${legal.address}.`}</p>
            <p>All prices are in Indian rupees and include taxes. A booking fee, if any, is shown with the results and before you pay.</p>
            {legal.grievanceName && (
              <p>
                {legal.grievanceTitle && !/grievance/i.test(legal.grievanceTitle) ? `Grievance officer: ${legal.grievanceName}, ${legal.grievanceTitle}` : `Grievance officer: ${legal.grievanceName}`} ·{" "}
                <a href={`mailto:${legal.grievanceEmail || email}`} className="hover:text-brand-700">{legal.grievanceEmail || email}</a> ·{" "}
                <a href={telHref(legal.grievancePhone || phone)} className="hover:text-brand-700">{legal.grievancePhone || phone}</a> · {legal.grievanceHours || BRAND.hours}
              </p>
            )}
            {(legal.gstin || legal.cin) && (
              <p>{[legal.gstin && `GSTIN ${legal.gstin}`, legal.cin && `CIN ${legal.cin}`].filter(Boolean).join(" · ")}</p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5 font-semibold text-ink-600"><Lock className="h-3.5 w-3.5 text-emerald-600" aria-hidden />Secure payments by {gatewayName(paymentMode())}</span>
            <Link href="/corporate" className="inline-flex items-center gap-1.5 font-semibold text-ink-600 hover:text-brand-700"><Briefcase className="h-3.5 w-3.5" aria-hidden />MaxTravel for Business</Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
