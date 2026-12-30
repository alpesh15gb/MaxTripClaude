import type { Metadata } from "next";
import { BRAND } from "@/lib/brand";
import { OFFER, listOf } from "@/lib/site/offer";
import { siteUrl } from "@/lib/site/url";

// One place for what search engines and link previews read: the page's title, description, its one
// address (canonical) and the Open Graph / X card that shows when someone shares the link.

/** The share picture made by src/app/opengraph-image.tsx. */
export const OG_IMAGE = { url: "/opengraph-image", width: 1200, height: 630, alt: "MaxTravel: flights, hotels, cabs and holidays from Secunderabad, Hyderabad" };

export const SITE_NAME = "MaxTravel";

type PageMeta = {
  /** Shown before " · MaxTravel" in the tab and in search results. */
  title: string;
  /** About 120 to 160 characters: what the page offers, in plain words. */
  description: string;
  /** The page's own address, without query string, e.g. "/flights/hyderabad-to-new-delhi". */
  path: string;
  /** Use the title as is, without " · MaxTravel" after it. */
  absoluteTitle?: boolean;
};

/** Title, description, canonical address and share cards for a public page. */
export function pageMetadata({ title, description, path, absoluteTitle }: PageMeta): Metadata {
  const shareTitle = absoluteTitle ? title : `${title} · ${SITE_NAME}`;
  return {
    title: absoluteTitle ? { absolute: title } : title,
    description,
    alternates: { canonical: path },
    openGraph: { type: "website", siteName: SITE_NAME, locale: "en_IN", url: path, title: shareTitle, description, images: [OG_IMAGE] },
    twitter: { card: "summary_large_image", title: shareTitle, description, images: [OG_IMAGE.url] },
  };
}

/** For pages that only make sense to one signed-in person, or mid-booking: kept out of search results. */
export const PRIVATE_PAGE: Metadata["robots"] = { index: false, follow: false };

// --- Structured data (schema.org JSON-LD) ---

/** The Google Business profile link from GOOGLE_BUSINESS_URL, only when it is a Google address. */
function googleBusinessUrl(): string[] {
  const u = process.env.GOOGLE_BUSINESS_URL?.trim();
  return u && /^https:\/\/(g\.page|maps\.app\.goo\.gl|(www\.)?google\.[a-z.]+|search\.google\.com)\//.test(u) ? [u] : [];
}

const ORG_ID = () => `${siteUrl()}/#organization`;
const SITE_ID = () => `${siteUrl()}/#website`;

/** The business itself, matching its Google Business profile (name, address, phone, hours). */
export function travelAgencySchema(email: string = BRAND.email) {
  const base = siteUrl();
  return {
    "@type": "TravelAgency",
    "@id": ORG_ID(),
    name: BRAND.name,
    alternateName: SITE_NAME,
    url: `${base}/`,
    logo: `${base}/brand/maxtravel-mark.png`,
    image: `${base}${OG_IMAGE.url}`,
    description: `Travel agency in Secunderabad, Hyderabad for ${listOf(["flights", "hotels", "cabs", OFFER.insurance && "travel insurance", "holiday packages", OFFER.visa && "visa help"])}.`,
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
    areaServed: { "@type": "Country", name: "India" },
    openingHoursSpecification: [
      { "@type": "OpeningHoursSpecification", dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"], opens: "09:00", closes: "21:00" },
    ],
    sameAs: [BRAND.instagram.url, ...googleBusinessUrl()],
  };
}

export function websiteSchema() {
  return { "@type": "WebSite", "@id": SITE_ID(), url: `${siteUrl()}/`, name: SITE_NAME, alternateName: BRAND.name, inLanguage: "en-IN", publisher: { "@id": ORG_ID() } };
}

/** Breadcrumb trail, e.g. [["Flights", "/flights"], ["Hyderabad to New Delhi", "/flights/hyderabad-to-new-delhi"]]. Home comes first by itself. */
export function breadcrumbSchema(trail: [name: string, path: string][]) {
  const base = siteUrl();
  return {
    "@type": "BreadcrumbList",
    itemListElement: [["Home", "/"] as [string, string], ...trail].map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: `${base}${path}` })),
  };
}

/** A <script type="application/ld+json"> body: one or more schema nodes, safe to put inside HTML. */
export function jsonLd(...nodes: object[]): string {
  const body = nodes.length === 1 ? { "@context": "https://schema.org", ...nodes[0] } : { "@context": "https://schema.org", "@graph": nodes };
  return JSON.stringify(body).replace(/</g, "\\u003c");
}
