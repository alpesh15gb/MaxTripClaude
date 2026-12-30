import { CITIES, CITY_BY_CODE, sellsCity, type City } from "@/lib/providers/mock/data";
import { parseRouteSlug, routePath, slug } from "@/lib/site/routes";

// City landing pages for hotels (/hotels/in/goa). Like the flight route pages, they never start a live
// supplier search: they carry the search form, set to that city, and plain facts about the city.

const BY_SLUG = new Map(CITIES.map((c) => [slug(c.name), c.code]));

export const cityPath = (code: string) => `/hotels/in/${slug(CITY_BY_CODE[code]?.name ?? code)}`;

export function parseCitySlug(s: string): City | null {
  const code = BY_SLUG.get(s.toLowerCase());
  return code && sellsCity(code) ? CITY_BY_CODE[code] : null;
}

/** Cities listed in the sitemap and the footer: the popular ones first, then Max Travel's home city and the rest. */
export const HOTEL_CITIES = [...CITIES.filter((c) => c.popular), ...CITIES.filter((c) => !c.popular)].map((c) => c.code).filter(sellsCity);

/** The flight route page from Hyderabad to this city, when the city has an airport we list. */
export function flightRouteFromHyderabad(city: City): string | null {
  if (city.code === "HYD") return null;
  const r = parseRouteSlug(`hyderabad-to-${slug(city.name)}`);
  return r ? routePath(r.from, r.to) : null;
}
