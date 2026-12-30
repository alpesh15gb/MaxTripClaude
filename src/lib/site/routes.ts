import { AIRPORTS, AIRPORT_BY_CODE, sellsRoute } from "@/lib/providers/mock/data";

// Route landing pages (/flights/hyderabad-to-new-delhi) for search engines and shared links. They show
// recent fares from the fare calendar and never start a live supplier search themselves.

export const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const BY_SLUG = new Map(AIRPORTS.map((a) => [slug(a.city), a.code]));

/** Routes listed in the sitemap and linked from each other: Hyderabad first, as Max Travel's home city. */
const ROUTES: [string, string][] = [
  ["HYD", "DEL"], ["HYD", "BOM"], ["HYD", "BLR"], ["HYD", "MAA"], ["HYD", "CCU"], ["HYD", "GOI"], ["HYD", "PNQ"], ["HYD", "AMD"],
  ["HYD", "COK"], ["HYD", "JAI"], ["HYD", "LKO"], ["HYD", "VNS"], ["HYD", "GAU"], ["HYD", "DXB"], ["HYD", "SIN"], ["HYD", "BKK"],
  ["HYD", "DOH"], ["HYD", "KUL"], ["DEL", "HYD"], ["BOM", "HYD"], ["BLR", "HYD"], ["MAA", "HYD"], ["DEL", "BOM"], ["BLR", "DEL"],
  // The other routes on the home page.
  ["BOM", "GOI"], ["DEL", "DXB"], ["MAA", "DEL"], ["BOM", "SIN"], ["CCU", "BLR"],
];
export const POPULAR_ROUTES = ROUTES.filter(([a, b]) => sellsRoute(a, b));

export const routeSlug = (from: string, to: string) => `${slug(AIRPORT_BY_CODE[from]?.city ?? from)}-to-${slug(AIRPORT_BY_CODE[to]?.city ?? to)}`;
export const routePath = (from: string, to: string) => `/flights/${routeSlug(from, to)}`;

/** The two airport codes for a route slug, or null when it isn't a known route. */
export function parseRouteSlug(s: string): { from: string; to: string } | null {
  const m = /^([a-z0-9-]+?)-to-([a-z0-9-]+)$/.exec(s.toLowerCase());
  if (!m) return null;
  const from = BY_SLUG.get(m[1]);
  const to = BY_SLUG.get(m[2]);
  return from && to && from !== to && sellsRoute(from, to) ? { from, to } : null;
}
