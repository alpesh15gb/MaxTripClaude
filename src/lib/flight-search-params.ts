// Reads a flight search from the address bar. On its own because it needs every airport, which the
// browser shouldn't download: the pages and routes that read searches run on the server.
import type { Cabin, FlightSearch } from "@/lib/providers/types";
import { airportOf } from "@/lib/airports";
import { sellsRoute } from "@/lib/providers/mock/data";
import { futureDay, get, int, isDay, type SP } from "@/lib/search-params";

/* /flights?from=DEL&to=BOM&date=YYYY-MM-DD&ret=YYYY-MM-DD&ad=1&ch=0&in=0&cabin=ECONOMY&direct=1 */
export function parseFlightSearch(sp: SP): FlightSearch | null {
  const from = get(sp, "from")?.toUpperCase();
  const to = get(sp, "to")?.toUpperCase();
  // Only airports we know: the codes go into cache keys, saved rows and live supplier calls.
  if (!from || !to || from === to || !airportOf(from) || !airportOf(to) || !sellsRoute(from, to)) return null;
  const date = futureDay(get(sp, "date"), 7);
  const retRaw = get(sp, "ret");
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
  };
}
