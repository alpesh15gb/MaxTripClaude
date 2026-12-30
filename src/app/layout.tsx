import { OFFER, listOf } from "@/lib/site/offer";
import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ChatButton } from "@/components/site/chat-button";
import { siteUrl } from "@/lib/site/url";
import { OG_IMAGE, SITE_NAME } from "@/lib/site/seo";

const DEFAULT_DESCRIPTION = `Book ${listOf(["flights", "hotels", "cabs", OFFER.insurance && "travel insurance"])} with MaxTravel. Clear prices, e-tickets by email, and a real travel desk in Secunderabad.`;

export async function generateMetadata(): Promise<Metadata> {
  // Ownership checks for Google Search Console and Bing Webmaster Tools (the HTML-tag method's content value).
  const google = process.env.GOOGLE_SITE_VERIFICATION?.trim();
  const bing = process.env.BING_SITE_VERIFICATION?.trim();
  return {
    metadataBase: new URL(siteUrl()),
    title: { default: `MaxTravel · Flights, Hotels, Cabs & ${OFFER.insurance ? "Travel Insurance" : "Holidays"}`, template: "%s · MaxTravel" },
    description: DEFAULT_DESCRIPTION,
    applicationName: SITE_NAME,
    // Every page names its own address without the query string, so search result pages and tracking
    // links (?utm_source=...) count as the page itself. Pages with their own canonical override this.
    alternates: { canonical: "./" },
    openGraph: { type: "website", siteName: SITE_NAME, locale: "en_IN", images: [OG_IMAGE] },
    twitter: { card: "summary_large_image", images: [OG_IMAGE.url] },
    ...(google || bing ? { verification: { ...(google ? { google } : {}), ...(bing ? { other: { "msvalidate.01": bing } } : {}) } } : {}),
  };
}
export const viewport: Viewport = { themeColor: "#341d85", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN">
      <body className="min-h-dvh">
        {children}
        <ChatButton />
      </body>
    </html>
  );
}
