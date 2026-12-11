import Link from "next/link";
import { ScrollToActive } from "./scroll-to-active";
import { currentActor } from "@/app/actions/booking";
import { addDays, cn, fmtDate, money, parseDay, toDay } from "@/lib/format";
import { priceList } from "@/lib/pricing";
import { flights, supplierMode, type FlightSearch } from "@/lib/providers";
import { isDomestic } from "@/lib/providers/mock/data";
import { flightSearchUrl } from "@/lib/search-params";

const shift = (d: string, n: number) => toDay(addDays(parseDay(d), n));

/** 7 days around the chosen date with the cheapest fare for each (streams in after the results). */
export async function DateStrip({ q, currentMin }: { q: FlightSearch; currentMin: number | null }) {
  const today = toDay(new Date());
  let start = shift(q.date, -3);
  if (start < today) start = today;
  const days = Array.from({ length: 7 }, (_, i) => shift(start, i));

  const prices = new Map<string, number | null>([[q.date, currentMin]]);
  if (supplierMode() === "MOCK") {
    const actor = await currentActor();
    await Promise.all(
      days
        .filter((d) => d !== q.date)
        .map(async (d) => {
          try {
            const res = await flights().search({ ...q, date: d, returnDate: undefined });
            const cheapest = res.onward.map((o) => ({ o, net: o.fares[0].total }));
            const sell = await priceList(
              cheapest,
              (x) => x.net,
              (x) => ({ product: "FLIGHT", channel: actor.channel, companyId: actor.companyId, airline: x.o.segments[0]?.airline, origin: q.from, destination: q.to, cabin: q.cabin, domestic: isDomestic(q.from, q.to) }),
            );
            prices.set(d, sell.length ? Math.min(...sell) : null);
          } catch {
            prices.set(d, null);
          }
        }),
    );
  }
  const known = [...prices.values()].filter((v): v is number => v != null);
  const low = known.length ? Math.min(...known) : null;
  const delta = (d: string) => Math.round((parseDay(d).getTime() - parseDay(q.date).getTime()) / 86400000);

  return (
    <nav aria-label="Fares on nearby dates" className="mt-4 overflow-hidden rounded-2xl border border-ink-100 bg-white shadow-soft">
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
                  {p != null ? money(p) : supplierMode() === "MOCK" ? "—" : "View"}
                </span>
                {active && <span className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-brand-600" />}
              </Link>
            </li>
          );
        })}
      </ScrollToActive>
    </nav>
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
