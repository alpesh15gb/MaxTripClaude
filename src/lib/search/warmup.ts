// Background warm-up for live mode, started from src/instrumentation.ts.
//
// 1. Hotels: a few seconds after start, reads TripJack's city list and the hotel ids of our popular
//    cities (no prices), so the first hotel search after a deploy doesn't wait for it.
// 2. Popular flight routes: every SEARCH_WARM_EVERY_MIN minutes (default 30), the SEARCH_WARM_TOP
//    routes shoppers searched most in the last 7 days (default 10), plus any routes pinned in
//    SEARCH_WARM_ROUTES="DEL-BOM,BOM-DEL", are searched one way for 1 adult for the next
//    SEARCH_WARM_DAYS days (default 3). Only searches that aren't fresh in the cache reach TripJack,
//    and all of them share the daily background budget (SEARCH_BACKGROUND_PER_DAY, default 300).
//    SEARCH_BACKGROUND=off or SEARCH_WARM_TOP=0 with no pinned routes turns this off.
import { addDays, toDay } from "@/lib/format";
import { CITIES, sellsCity, sellsRoute } from "@/lib/providers/mock/data";
import { warmHotelStatic } from "@/lib/providers/tripjack/hotels";
import { backgroundOn, enqueue } from "./background";
import { flightKey, popularRoutes, warmFlights } from "./flights";
import type { Cabin, FlightSearch } from "@/lib/providers";

const g = globalThis as unknown as { __mtWarmup?: boolean };

export function parseRoutes(v: string | undefined) {
  return (v ?? "")
    .split(/[,\s]+/)
    .map((r) => r.trim().toUpperCase())
    .filter((r) => /^[A-Z]{3}-[A-Z]{3}$/.test(r))
    .map((r) => r.split("-") as [string, string])
    .filter(([a, b]) => a !== b)
    .slice(0, 30);
}

/** Routes to keep warm: pinned first, then the most searched, without repeats. */
export async function routesToWarm(): Promise<{ from: string; to: string; cabin: Cabin }[]> {
  const top = Math.min(30, Math.max(0, Number(process.env.SEARCH_WARM_TOP ?? 10) || 0));
  const pinned = parseRoutes(process.env.SEARCH_WARM_ROUTES).map(([from, to]) => ({ from, to, cabin: "ECONOMY" as Cabin }));
  const popular = top ? (await popularRoutes(top).catch(() => [])).map((r) => ({ from: r.origin, to: r.dest, cabin: r.cabin as Cabin })) : [];
  const seen = new Set<string>();
  return [...pinned, ...popular].filter((r) => {
    const k = `${r.from}-${r.to}-${r.cabin}`;
    if (seen.has(k) || r.from === r.to || !sellsRoute(r.from, r.to)) return false;
    seen.add(k);
    return true;
  });
}

export async function warmRoutesOnce() {
  const days = Math.min(14, Math.max(1, Number(process.env.SEARCH_WARM_DAYS) || 3));
  const routes = await routesToWarm();
  let queued = 0;
  for (const r of routes) {
    for (let d = 1; d <= days; d++) {
      const q: FlightSearch = { from: r.from, to: r.to, date: toDay(addDays(new Date(), d)), pax: { adults: 1, children: 0, infants: 0 }, cabin: r.cabin };
      if (enqueue(flightKey(q), () => warmFlights(q))) queued++;
    }
  }
  return { routes: routes.length, queued };
}

export function startWarmup() {
  if (g.__mtWarmup) return;
  g.__mtWarmup = true;

  // Tried again later when TripJack was down, so hotels come back without waiting for a shopper's search.
  const cities = CITIES.filter((c) => c.popular && sellsCity(c.code)).map((c) => c.code);
  const hotels = async () => {
    const ready = await warmHotelStatic(cities).catch((e) => (console.warn("[warmup] hotels:", (e as Error).message), 0));
    if (!ready) setTimeout(hotels, 15 * 60_000).unref?.();
  };
  setTimeout(hotels, 5000);

  if (!backgroundOn()) return;
  const every = Math.max(10, Number(process.env.SEARCH_WARM_EVERY_MIN) || 30) * 60_000;
  const loop = () =>
    warmRoutesOnce()
      .then((r) => r.queued && console.info(`[warmup] ${r.routes} routes, ${r.queued} searches queued`))
      .catch((e) => console.warn("[warmup] flights:", (e as Error).message));
  setTimeout(loop, 20_000);
  setInterval(loop, every).unref?.();
}
