import type { MetadataRoute } from "next";
import { pageOff } from "@/lib/site/offer";
import { siteUrl } from "@/lib/site/url";
import { POPULAR_ROUTES, routePath } from "@/lib/site/routes";
import { HOTEL_CITIES, cityPath } from "@/lib/site/cities";

// Only pages that answer 200 and may be indexed: no redirects (/pricing, /corporate), nothing robots.txt
// blocks, nothing marked noindex. No lastModified: these pages don't record when their text changed,
// and a date that is always "now" teaches search engines to ignore it.
export const dynamic = "force-dynamic";

const STATIC_PAGES: [string, number, MetadataRoute.Sitemap[number]["changeFrequency"]][] = [
  ["/", 1, "daily"],
  ["/flights", 0.9, "daily"],
  ["/hotels", 0.8, "daily"],
  ["/cabs", 0.6, "weekly"],
  ["/insurance", 0.6, "weekly"],
  ["/tours", 0.7, "weekly"],
  ["/visa", 0.7, "weekly"],
  ["/corporate/register", 0.5, "monthly"],
  ["/about", 0.5, "monthly"],
  ["/contact", 0.6, "monthly"],
  ["/terms", 0.3, "yearly"],
  ["/privacy", 0.3, "yearly"],
  ["/refund-policy", 0.3, "yearly"],
  ["/shipping-policy", 0.2, "yearly"],
  ["/fees", 0.3, "yearly"],
];

export default function sitemap(): MetadataRoute.Sitemap {
  const base = siteUrl();
  return [
    ...STATIC_PAGES.filter(([p]) => !pageOff(p)).map(([p, priority, changeFrequency]) => ({ url: `${base}${p}`, changeFrequency, priority })),
    ...POPULAR_ROUTES.map(([a, b]) => ({ url: `${base}${routePath(a, b)}`, changeFrequency: "daily" as const, priority: 0.7 })),
    ...HOTEL_CITIES.map((c) => ({ url: `${base}${cityPath(c)}`, changeFrequency: "weekly" as const, priority: 0.6 })),
  ];
}
