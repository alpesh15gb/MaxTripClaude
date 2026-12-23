import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site/url";

// Search engines may read the public pages but not the booking and account areas, and not search
// results with a query string (each one is a live supplier search). The admin area isn't named here,
// because anyone can read this file: its pages say "noindex" themselves (see next.config.ts).
export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  const base = siteUrl();
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/corporate", "/api/", "/checkout", "/booking", "/account", "/trips", "/pay", "/login", "/signup", "/forgot-password", "/reset-password", "/*?*"],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}
