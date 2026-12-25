import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site/url";

// Search engines may read the public pages but not the booking and account areas, and not search
// results with a query string (each one is a live supplier search). The admin area isn't named here,
// because anyone can read this file: its pages say "noindex" themselves (see middleware.ts).
// /corporate/register is the one public page of the business portal: it describes MaxTravel Business.
export const dynamic = "force-dynamic";

const DISALLOWED = ["/corporate", "/api/", "/checkout", "/booking", "/account", "/trips", "/pay", "/login", "/signup", "/forgot-password", "/reset-password", "/*?*"];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: ["/", "/corporate/register$"], disallow: DISALLOWED }],
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}
