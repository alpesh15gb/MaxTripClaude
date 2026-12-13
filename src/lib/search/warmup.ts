// Background warm-up for live mode, started from src/instrumentation.ts.
//
// 1. Hotels: a few seconds after start, reads TripJack's city list and the hotel ids of our popular
//    cities (no prices), so the first hotel search after a deploy doesn't wait for it.
// 2. Flights (opt-in): SEARCH_WARM_ROUTES="DEL-BOM,BOM-DEL,BLR-DEL" keeps those routes' one-way economy
//    searches for 1 adult in the cache for the next SEARCH_WARM_DAYS days (default 3), refreshed every
//    SEARCH_WARM_EVERY_MIN minutes (default 15), one call at a time. Off by default because every
//    refresh is a real TripJack search and suppliers watch the look-to-book ratio: 5 routes x 3 days
//    every 15 minutes is about 1,400 searches a day.
import { addDays, toDay } from "@/lib/format";
import { CITIES } from "@/lib/providers/mock/data";
import { warmHotelStatic } from "@/lib/providers/tripjack/hotels";
import { warmFlights } from "./flights";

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

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function warmRoutesOnce(routes: [string, string][], days: number) {
  for (const [from, to] of routes) {
    for (let d = 1; d <= days; d++) {
      const date = toDay(addDays(new Date(), d));
      const state = warmFlights({ from, to, date, pax: { adults: 1, children: 0, infants: 0 }, cabin: "ECONOMY" });
      if (state === "started") await sleep(4000); // one TripJack search at a time, gently
    }
  }
}

export function startWarmup() {
  if (g.__mtWarmup) return;
  g.__mtWarmup = true;

  setTimeout(() => {
    warmHotelStatic(CITIES.filter((c) => c.popular).map((c) => c.code)).catch((e) => console.warn("[warmup] hotels:", (e as Error).message));
  }, 5000);

  const routes = parseRoutes(process.env.SEARCH_WARM_ROUTES);
  if (!routes.length) return;
  const days = Math.min(14, Math.max(1, Number(process.env.SEARCH_WARM_DAYS) || 3));
  const every = Math.max(10, Number(process.env.SEARCH_WARM_EVERY_MIN) || 15) * 60_000;
  console.info(`[warmup] keeping ${routes.length} routes x ${days} days warm every ${every / 60_000} min`);
  const loop = () => warmRoutesOnce(routes, days).catch((e) => console.warn("[warmup] flights:", (e as Error).message));
  setTimeout(loop, 15_000);
  setInterval(loop, every).unref?.();
}
