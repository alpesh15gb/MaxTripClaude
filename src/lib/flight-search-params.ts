// Reads a flight search from the address bar. On its own because it needs every airport, which the
// browser shouldn't download: the pages and routes that read searches run on the server.
import { MAX_FLIGHT_LEGS, type Cabin, type FlightLegQuery, type FlightSearch } from "@/lib/providers/types";
import { airportOf } from "@/lib/airports";
import { sellsRoute } from "@/lib/providers/mock/data";
import { futureDay, get, int, isDay, type SP } from "@/lib/search-params";

// Only airports we know: the codes go into cache keys, saved rows and live supplier calls.
const flyable = (from: string, to: string) => from !== to && !!airportOf(from) && !!airportOf(to) && sellsRoute(from, to);

/** The flights of a multi-city link, or null when any of them can't be searched. */
function parseLegs(raw: string): FlightLegQuery[] | null {
  const parts = raw.split("_");
  if (parts.length < 2 || parts.length > MAX_FLIGHT_LEGS) return null;
  const legs: FlightLegQuery[] = [];
  for (const part of parts) {
    const m = /^([A-Z]{3})-([A-Z]{3})-(\d{4}-\d{2}-\d{2})$/.exec(part.toUpperCase());
    if (!m || !flyable(m[1], m[2])) return null;
    // A date gone by moves forward, and no flight is dated before the one ahead of it.
    const date = futureDay(m[3], 7);
    const before = legs.at(-1)?.date;
    legs.push({ from: m[1], to: m[2], date: before && date < before ? before : date });
  }
  return legs;
}

/* /flights?from=DEL&to=BOM&date=YYYY-MM-DD&ret=YYYY-MM-DD&ad=1&ch=0&in=0&cabin=ECONOMY&direct=1[&multi=...] */
export function parseFlightSearch(sp: SP): FlightSearch | null {
  const multi = get(sp, "multi");
  const legs = multi ? parseLegs(multi) : undefined;
  if (legs === null) return null;
  const from = legs ? legs[0].from : get(sp, "from")?.toUpperCase();
  const to = legs ? legs[0].to : get(sp, "to")?.toUpperCase();
  if (!from || !to || !flyable(from, to)) return null;
  const date = legs ? legs[0].date : futureDay(get(sp, "date"), 7);
  const retRaw = legs ? undefined : get(sp, "ret");
  const returnDate = isDay(retRaw) && retRaw! >= date ? retRaw : undefined;
  const cabin = (["ECONOMY", "PREMIUM_ECONOMY", "BUSINESS", "FIRST"].includes(get(sp, "cabin") ?? "") ? get(sp, "cabin") : "ECONOMY") as Cabin;
  const adults = int(get(sp, "ad"), 1, 1, 9);
  return {
    from,
    to,
    date,
    returnDate,
    cabin,
    pax: { adults, children: int(get(sp, "ch"), 0, 0, 9 - adults), infants: Math.min(adults, int(get(sp, "in"), 0, 0, 4)) },
    directOnly: get(sp, "direct") === "1",
    ...(legs ? { legs } : {}),
  };
}
