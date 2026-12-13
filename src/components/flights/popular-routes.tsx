import { SearchLink } from "@/components/search/prefetch-link";
import { ArrowRight } from "lucide-react";
import { addDays, toDay } from "@/lib/format";
import { AIRPORT_BY_CODE } from "@/lib/providers/mock/data";
import { flightSearchUrl } from "@/lib/search-params";

const ROUTES: [string, string][] = [
  ["DEL", "BOM"], ["BOM", "DEL"], ["BLR", "DEL"], ["DEL", "GOI"], ["BOM", "BLR"], ["HYD", "DEL"],
  ["DEL", "DXB"], ["BOM", "DXB"], ["DEL", "SIN"], ["BLR", "BKK"], ["MAA", "SIN"], ["DEL", "LHR"],
];

export function PopularRoutes() {
  const date = toDay(addDays(new Date(), 7));
  return (
    <section className="mt-10" aria-labelledby="pop-routes">
      <h2 id="pop-routes" className="text-lg font-extrabold text-ink-900">Popular routes</h2>
      <ul className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {ROUTES.map(([from, to]) => (
          <li key={from + to}>
            <SearchLink
              kind="flight"
              href={flightSearchUrl({ from, to, date, pax: { adults: 1, children: 0, infants: 0 }, cabin: "ECONOMY" })}
              className="group flex items-center justify-between gap-3 rounded-xl border border-ink-100 bg-white px-4 py-3 shadow-soft transition hover:border-brand-200"
            >
              <span className="min-w-0">
                <span className="block text-sm font-bold text-ink-900">{AIRPORT_BY_CODE[from]?.city} → {AIRPORT_BY_CODE[to]?.city}</span>
                <span className="block text-xs text-ink-500">{from} – {to}</span>
              </span>
              <ArrowRight className="h-4 w-4 shrink-0 text-ink-400 transition group-hover:translate-x-0.5 group-hover:text-brand-600" aria-hidden />
            </SearchLink>
          </li>
        ))}
      </ul>
    </section>
  );
}
