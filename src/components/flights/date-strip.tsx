import Link from "next/link";
import { ScrollToActive } from "./scroll-to-active";
import { CalendarJump } from "./calendar-jump";
import { currentActor } from "@/app/actions/booking";
import { addDays, cn, fmtDate, money, parseDay, toDay } from "@/lib/format";
import { priceList } from "@/lib/pricing";
import { supplierMode, type FlightSearch } from "@/lib/providers";
import { cachedCalendar, daysAround, searchFlights, warmFlights } from "@/lib/search/flights";
import { fareCalendar } from "@/lib/search/fare-calendar";
import { currentVisitor, takeBackground } from "@/lib/search/limit";
import { isDomestic } from "@/lib/providers/mock/data";
import { flightSearchUrl } from "@/lib/search-params";

const shift = (d: string, n: number) => toDay(addDays(parseDay(d), n));

/**
 * 7 days around the chosen date with the cheapest fare for each (streams in after the results).
 * Prices come from searches already in the cache (anyone's recent search of the same route), so this
 * costs no extra supplier calls in live mode; the sandbox fills the gaps by searching.
 */
export async function DateStrip({ q, currentMin }: { q: FlightSearch; currentMin: number | null }) {
  const days = daysAround(q.date);
  const actor = await currentActor();
  const nets = cachedCalendar(q, days);
  if (supplierMode() === "MOCK" && !q.returnDate) {
    await Promise.all(
      days
        .filter((d) => d !== q.date && !nets.get(d))
        .map(async (d) => {
          try {
            const { value } = await searchFlights({ ...q, date: d, returnDate: undefined });
            const c = value.onward.reduce<(typeof value.onward)[number] | null>((a, o) => (!a || o.fares[0].total < a.fares[0].total ? o : a), null);
            nets.set(d, c ? { net: c.fares[0].total, option: c } : null);
          } catch {
            nets.set(d, null);
          }
        }),
    );
  }
  const others = days.filter((d) => d !== q.date && nets.get(d));
  const sell = await priceList(
    others,
    (d) => nets.get(d)!.net,
    (d) => ({ product: "FLIGHT", channel: actor.channel, companyId: actor.companyId, airline: nets.get(d)!.option.segments[0]?.airline, origin: q.from, destination: q.to, cabin: q.cabin, domestic: isDomestic(q.from, q.to) }),
  );
  // On a round trip the strip shows one-way fares for other days, which aren't comparable with the
  // searched round-trip total; keep only the searched day's price then.
  const prices = new Map<string, number | null>(days.map((d) => [d, null]));
  if (!q.returnDate) others.forEach((d, i) => prices.set(d, sell[i]));
  // Live mode: days nobody searched in the last few hours fall back to the saved fare calendar, which
  // also queues a few background searches inside the daily budget. Those are one-adult fares, so they
  // only stand in for a one-adult search.
  const oneAdult = q.pax.adults === 1 && q.pax.children === 0 && q.pax.infants === 0;
  if (!q.returnDate && oneAdult && supplierMode() !== "MOCK" && days.some((d) => d !== q.date && prices.get(d) == null)) {
    try {
      const visitor = await currentVisitor();
      const cal = await fareCalendar({ from: q.from, to: q.to, cabin: q.cabin }, days[0], days.length, {
        channel: actor.channel,
        companyId: actor.companyId,
        fill: takeBackground(visitor) ? (x) => warmFlights(x) : undefined,
        visitor,
      });
      for (const c of cal) if (c.date !== q.date && prices.get(c.date) == null && c.price != null) prices.set(c.date, c.price);
    } catch {
      // The strip still works with what it has.
    }
  }
  prices.set(q.date, currentMin);
  const known = [...prices.values()].filter((v): v is number => v != null);
  const low = known.length ? Math.min(...known) : null;
  const delta = (d: string) => Math.round((parseDay(d).getTime() - parseDay(q.date).getTime()) / 86400000);

  return (
    <div className="mt-4 flex items-stretch gap-2">
    <nav aria-label="Fares on nearby dates" className="min-w-0 flex-1 overflow-hidden rounded-2xl border border-ink-100 bg-white shadow-soft">
      <ScrollToActive className="relative flex overflow-x-auto scrollbar-none">
        {days.map((d) => {
          const p = prices.get(d);
          const active = d === q.date;
          const href = flightSearchUrl({ ...q, date: d, returnDate: q.returnDate ? (shift(q.returnDate, delta(d)) >= d ? shift(q.returnDate, delta(d)) : d) : undefined });
          return (
            <li key={d} className="min-w-[6.5rem] flex-1 border-r border-ink-100 last:border-r-0">
              <Link
                href={href}
                aria-current={active ? "date" : undefined}
                className={cn("relative flex h-16 flex-col items-center justify-center px-2 text-center transition", active ? "bg-brand-50" : "hover:bg-ink-50")}
              >
                <span className={cn("text-xs font-semibold", active ? "text-brand-700" : "text-ink-600")}>{fmtDate(d, { weekday: "short", day: "numeric", month: "short" })}</span>
                <span className={cn("mt-0.5 text-sm font-extrabold tabular", p != null && p === low ? "text-emerald-600" : active ? "text-brand-800" : "text-ink-900")}>
                  {p != null ? money(p) : supplierMode() === "MOCK" && !q.returnDate ? "—" : "See fares"}
                </span>
                {active && <span className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-brand-600" />}
              </Link>
            </li>
          );
        })}
      </ScrollToActive>
    </nav>
    <CalendarJump q={q} />
    </div>
  );
}

export function DateStripSkeleton() {
  return (
    <div className="mt-4 flex overflow-hidden rounded-2xl border border-ink-100 bg-white shadow-soft" aria-hidden>
      {Array.from({ length: 7 }).map((_, i) => (
        <div key={i} className="flex h-16 min-w-[6.5rem] flex-1 flex-col items-center justify-center gap-1.5 border-r border-ink-100 last:border-0">
          <div className="skeleton h-3 w-16" />
          <div className="skeleton h-3.5 w-12" />
        </div>
      ))}
    </div>
  );
}
