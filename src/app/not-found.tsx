import type { Metadata } from "next";
import Link from "next/link";
import { BedDouble, Car, Home, Plane, ShieldCheck } from "lucide-react";
import { OFFER } from "@/lib/site/offer";
import { cn } from "@/lib/format";
import { SiteHeader } from "@/components/site/site-header";
import { SiteFooter } from "@/components/site/site-footer";
import { MobileTabBar } from "@/components/site/mobile-tab-bar";
import { buttonClass } from "@/components/ui";
import { Maxi } from "@/components/maxi";

export const metadata: Metadata = { title: "Page not found", robots: { index: false } };

const LINKS = [
  { href: "/flights", label: "Flights", icon: Plane },
  { href: "/hotels", label: "Hotels", icon: BedDouble },
  { href: "/cabs", label: "Cabs", icon: Car },
  ...(OFFER.insurance ? [{ href: "/insurance", label: "Insurance", icon: ShieldCheck }] : []),
];

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main id="main" className="flex-1">
        <section className="container-page flex flex-col items-center py-20 text-center sm:py-28">
          <Maxi pose="sorry" eager className="mb-6 h-32 sm:h-40" />
          <p className="text-sm font-bold uppercase tracking-[0.16em] text-accent-600">Error 404</p>
          <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-ink-900 sm:text-4xl">We couldn&apos;t find that page</h1>
          <p className="mt-3 max-w-md text-ink-500">The link may be old or mistyped. You can start a new search below, or go back to the home page.</p>
          <Link href="/" className={buttonClass("primary", "lg", "mt-8")}>
            <Home className="h-4 w-4" /> Back to home
          </Link>
          <ul className={cn("mt-10 grid w-full max-w-lg gap-3", LINKS.length === 4 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3")}>
            {LINKS.map(({ href, label, icon: Icon }) => (
              <li key={href}>
                <Link href={href} className="flex flex-col items-center gap-2 rounded-2xl border border-ink-100 bg-white p-4 text-sm font-semibold text-ink-800 shadow-soft transition hover:-translate-y-0.5 hover:shadow-lift">
                  <Icon className="h-5 w-5 text-brand-600" aria-hidden /> {label}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </main>
      <SiteFooter />
      <MobileTabBar />
    </div>
  );
}
