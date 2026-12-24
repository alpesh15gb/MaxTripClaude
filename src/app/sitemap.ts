import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site/url";
import { POPULAR_ROUTES, routePath } from "@/lib/site/routes";

export const dynamic = "force-dynamic";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = siteUrl();
  const now = new Date();
  const pages: [string, number, MetadataRoute.Sitemap[number]["changeFrequency"]][] = [
    ["/", 1, "daily"],
    ["/flights", 0.9, "daily"],
    ["/hotels", 0.8, "daily"],
    ["/cabs", 0.6, "weekly"],
    ["/insurance", 0.6, "weekly"],
    ["/tours", 0.7, "weekly"],
    ["/visa", 0.7, "weekly"],
    ["/corporate", 0.5, "monthly"],
    ["/about", 0.5, "monthly"],
    ["/contact", 0.6, "monthly"],
    ["/terms", 0.3, "yearly"],
    ["/privacy", 0.3, "yearly"],
    ["/refund-policy", 0.3, "yearly"],
    ["/shipping-policy", 0.2, "yearly"],
    ["/fees", 0.3, "yearly"],
  ];
  return [
    ...pages.map(([p, priority, changeFrequency]) => ({ url: `${base}${p}`, lastModified: now, changeFrequency, priority })),
    ...POPULAR_ROUTES.map(([a, b]) => ({ url: `${base}${routePath(a, b)}`, lastModified: now, changeFrequency: "daily" as const, priority: 0.7 })),
  ];
}
