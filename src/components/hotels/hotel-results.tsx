"use client";
// Hotel results with client-side filters + sort (the full list for a city is small, so filtering is instant).
import Link from "next/link";
import { useMemo, useState, useEffect } from "react";
import { Check, ChevronRight, MapPin, SlidersHorizontal, X, Coffee, BadgeCheck, Search, Hotel as HotelIcon } from "lucide-react";
import { useSessionState } from "@/lib/use-session-state";
import type { HotelSummary } from "@/lib/providers/types";
import { Picture } from "@/components/art";
import { Stars, RatingPill, EmptyState, Button, buttonClass } from "@/components/ui";
import { cn, money } from "@/lib/format";
import { AmenityIcon } from "./amenity-icon";
import { prefetchSearch } from "@/lib/prefetch-client";
import { isNegativeTrait, placeLine } from "@/lib/hotels/text";
import { useModalKeys } from "@/lib/use-modal-keys";

export interface PricedHotel {
  /** Without the supplier's prices: this goes to the browser. */
  h: Omit<HotelSummary, "fromPrice" | "totalFrom">;
  total: number; // sell price for the whole stay, all rooms
  perNight: number; // sell price per room per night
}

type Sort = "popular" | "price" | "rating" | "stars";
const SORTS: { id: Sort; label: string }[] = [
  { id: "popular", label: "Popular" },
  { id: "price", label: "Price: low to high" },
  { id: "rating", label: "Guest rating" },
  { id: "stars", label: "Star rating" },
];
const RATINGS = [0, 3.5, 4, 4.5];

interface Filters {
  maxPrice: number;
  stars: number[];
  minRating: number;
  freeCancel: boolean;
  payAtHotel: boolean;
  name: string;
  breakfast: boolean;
  types: string[];
  amenities: string[];
}

export function HotelResults({ items, query, nights, rooms, cityName }: { items: PricedHotel[]; query: string; nights: number; rooms: number; cityName: string }) {
  const priceCeil = useMemo(() => Math.max(1000, Math.ceil(Math.max(0, ...items.map((i) => i.perNight)) / 500) * 500), [items]);
  // The slider starts at the cheapest stay (rounded up to ₹100) so it never hides every result.
  const priceMin = useMemo(() => Math.min(priceCeil, Math.ceil(Math.min(...items.map((i) => i.perNight), priceCeil) / 100) * 100), [items, priceCeil]);
  // Only the star levels these results have, and the guest-rating sort only when ratings exist.
  const starLevels = useMemo(() => [...new Set(items.map((i) => i.h.stars).filter((s) => s >= 1 && s <= 5))].sort((a, b) => a - b), [items]);
  const hasRatings = useMemo(() => items.some((i) => i.h.rating > 0), [items]);
  const sorts = hasRatings ? SORTS : SORTS.filter((s) => s.id !== "rating");
  const empty: Filters = { maxPrice: priceCeil, stars: [], minRating: 0, freeCancel: false, payAtHotel: false, name: "", breakfast: false, types: [], amenities: [] };
  const [f, setF] = useSessionState<Filters>(`mt:hr:${query}:filters`, empty);
  const [sortPick, setSort] = useSessionState<Sort>(`mt:hr:${query}:sort`, "popular");
  const sort: Sort = sortPick === "rating" && !hasRatings ? "popular" : sortPick;
  const needle = f.name.trim().toLowerCase();
  const [sheet, setSheet] = useState(false);

  useEffect(() => {
    document.body.style.overflow = sheet ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [sheet]);
  const sheetRef = useModalKeys(sheet, () => setSheet(false));

  const typeCounts = useMemo(() => count(items.map((i) => i.h.propertyType)), [items]);
  const amenityCounts = useMemo(() => count(items.flatMap((i) => i.h.amenities)), [items]);
  const topAmenities = Object.entries(amenityCounts).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k]) => k);

  const shown = useMemo(() => {
    const list = items.filter(({ h, perNight }) => {
      if (perNight > f.maxPrice) return false;
      if (f.stars.length && !f.stars.includes(h.stars)) return false;
      if (h.rating < f.minRating) return false;
      if (f.freeCancel && !h.tags.includes("Free cancellation")) return false;
      if (f.payAtHotel && !h.tags.includes("Pay at hotel")) return false;
      if (needle && !`${h.name} ${h.area}`.toLowerCase().includes(needle)) return false;
      if (f.breakfast && !h.tags.includes("Breakfast included")) return false;
      if (f.types.length && !f.types.includes(h.propertyType)) return false;
      if (f.amenities.length && !f.amenities.every((a) => h.amenities.includes(a))) return false;
      return true;
    });
    const score = (x: PricedHotel) => x.h.rating * Math.log10(x.h.reviews + 10) + x.h.stars * 0.3;
    return [...list].sort((a, b) =>
      sort === "price" ? a.perNight - b.perNight : sort === "rating" ? b.h.rating - a.h.rating || b.h.reviews - a.h.reviews : sort === "stars" ? b.h.stars - a.h.stars || a.perNight - b.perNight : score(b) - score(a),
    );
  }, [items, f, sort]);

  const activeCount =
    (f.maxPrice < priceCeil ? 1 : 0) + f.stars.length + (f.minRating ? 1 : 0) + (f.freeCancel ? 1 : 0) + (f.payAtHotel ? 1 : 0) + (needle ? 1 : 0) + (f.breakfast ? 1 : 0) + f.types.length + f.amenities.length;
  const toggle = <K extends "stars" | "types" | "amenities">(k: K, v: Filters[K][number]) =>
    setF((p) => ({ ...p, [k]: (p[k] as (typeof v)[]).includes(v) ? (p[k] as (typeof v)[]).filter((x) => x !== v) : [...(p[k] as (typeof v)[]), v] }));

  const panel = (
    <div className="space-y-6">
      <FilterGroup title="Hotel name or area">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" aria-hidden />
          <input
            type="search"
            value={f.name}
            onChange={(e) => setF((p) => ({ ...p, name: e.target.value }))}
            placeholder="e.g. Taj, Calangute"
            aria-label="Search by hotel name or area"
            className="block h-11 w-full rounded-xl border border-ink-200 bg-white pl-9 pr-3 text-sm text-ink-900 placeholder:text-ink-400 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/15"
          />
        </div>
      </FilterGroup>
      <FilterGroup title="Price per night">
        <div className="flex items-center justify-between text-sm">
          <span className="text-ink-500">Up to</span>
          <span className="font-bold text-ink-900 tabular">{f.maxPrice >= priceCeil ? "Any price" : money(f.maxPrice)}</span>
        </div>
        <input
          type="range"
          aria-label="Maximum price per night"
          min={priceMin}
          max={priceCeil}
          step={100}
          value={f.maxPrice}
          onChange={(e) => setF((p) => ({ ...p, maxPrice: Number(e.target.value) }))}
          className="mt-3 w-full accent-brand-600"
        />
        <div className="mt-1 flex justify-between text-xs text-ink-400 tabular">
          <span>{money(priceMin)}</span>
          <span>{money(priceCeil)}+</span>
        </div>
      </FilterGroup>
      {starLevels.length > 1 && (
      <FilterGroup title="Star rating">
        <div className={cn("grid gap-2", starLevels.length >= 5 ? "grid-cols-5" : "grid-cols-4")}>
          {starLevels.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={f.stars.includes(s)}
              onClick={() => toggle("stars", s)}
              className={cn(
                "flex h-11 items-center justify-center gap-1 rounded-xl border text-sm font-semibold transition",
                f.stars.includes(s) ? "border-brand-500 bg-brand-50 text-brand-700" : "border-ink-200 bg-white text-ink-700 hover:border-ink-300",
              )}
            >
              {s}
              <span className="text-amber-400">★</span>
            </button>
          ))}
        </div>
      </FilterGroup>
      )}
      {hasRatings && (
      <FilterGroup title="Guest rating">
        <div className="grid grid-cols-2 gap-2">
          {RATINGS.map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={f.minRating === r}
              onClick={() => setF((p) => ({ ...p, minRating: r }))}
              className={cn(
                "h-11 rounded-xl border text-sm font-semibold transition",
                f.minRating === r ? "border-brand-500 bg-brand-50 text-brand-700" : "border-ink-200 bg-white text-ink-700 hover:border-ink-300",
              )}
            >
              {r ? `${r}+` : "Any"}
            </button>
          ))}
        </div>
      </FilterGroup>
      )}
      <FilterGroup title="Popular">
        <CheckRow checked={f.freeCancel} onChange={(v) => setF((p) => ({ ...p, freeCancel: v }))} label="Free cancellation" count={items.filter((i) => i.h.tags.includes("Free cancellation")).length} />
        {items.some((i) => i.h.tags.includes("Pay at hotel")) && (
          <CheckRow checked={f.payAtHotel} onChange={(v) => setF((p) => ({ ...p, payAtHotel: v }))} label="Pay at hotel" count={items.filter((i) => i.h.tags.includes("Pay at hotel")).length} />
        )}
        <CheckRow checked={f.breakfast} onChange={(v) => setF((p) => ({ ...p, breakfast: v }))} label="Breakfast included" count={items.filter((i) => i.h.tags.includes("Breakfast included")).length} />
      </FilterGroup>
      <FilterGroup title="Property type">
        {Object.entries(typeCounts)
          .sort((a, b) => b[1] - a[1])
          .map(([t, n]) => (
            <CheckRow key={t} checked={f.types.includes(t)} onChange={() => toggle("types", t)} label={t} count={n} />
          ))}
      </FilterGroup>
      <FilterGroup title="Amenities">
        {topAmenities.filter((a) => !isNegativeTrait(a)).map((a) => (
          <CheckRow key={a} checked={f.amenities.includes(a)} onChange={() => toggle("amenities", a)} label={a} count={amenityCounts[a]} />
        ))}
      </FilterGroup>
    </div>
  );

  return (
    <div className="container-page py-6 sm:py-8">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-ink-900 sm:text-2xl">
            {`${shown.length} ${shown.length === 1 ? "stay" : "stays"} in ${cityName}`}
          </h1>
          <p className="text-sm text-ink-500">
            {`Prices for ${nights} ${nights > 1 ? "nights" : "night"}, ${rooms} ${rooms > 1 ? "rooms" : "room"}, including taxes`}
          </p>
        </div>
      </div>

      <div className="mt-5 grid gap-6 lg:grid-cols-[280px_1fr]">
        {/* Desktop filter sidebar */}
        <aside className="hidden lg:block">
          <div className="sticky top-24 rounded-2xl border border-ink-100 bg-white p-5 shadow-soft">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="font-bold text-ink-900">Filters</h2>
              {activeCount > 0 && (
                <button type="button" onClick={() => setF(empty)} className="text-sm font-semibold text-brand-600 hover:text-brand-700">
                  Clear all
                </button>
              )}
            </div>
            {panel}
          </div>
        </aside>

        <div className="min-w-0">
          {/* Sort + mobile filter trigger */}
          <div className="mb-4 flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSheet(true)}
              className="relative inline-flex h-11 shrink-0 items-center gap-2 rounded-xl border border-ink-200 bg-white px-4 text-sm font-semibold text-ink-800 lg:hidden"
            >
              <SlidersHorizontal className="h-4 w-4" /> Filters
              {activeCount > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-brand-600 px-1 text-[11px] font-bold text-white">{activeCount}</span>}
            </button>
            <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto rounded-xl border border-ink-100 bg-white p-1 shadow-soft scrollbar-none" role="tablist" aria-label="Sort hotels">
              {sorts.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  aria-selected={sort === s.id}
                  onClick={() => setSort(s.id)}
                  className={cn(
                    "h-9 shrink-0 whitespace-nowrap rounded-lg px-2.5 text-[13px] font-semibold transition sm:px-3.5 sm:text-sm",
                    sort === s.id ? "bg-brand-600 text-white shadow-sm" : "text-ink-600 hover:bg-ink-50 hover:text-ink-900",
                  )}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          {shown.length === 0 ? (
            <EmptyState
              icon={<HotelIcon className="h-6 w-6" />}
              title="No stays match these filters"
              body="Try widening your price range or removing a filter or two."
              action={<Button variant="secondary" onClick={() => setF(empty)}>Clear all filters</Button>}
            />
          ) : (
            <ul className="space-y-4">
              {shown.map((x, i) => (
                <li key={x.h.id} className="animate-fade-up" style={{ animationDelay: `${Math.min(i, 8) * 30}ms` }}>
                  <HotelCard x={x} query={query} nights={nights} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Mobile bottom sheet */}
      {sheet && (
        <div ref={sheetRef} className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Filters">
          <button type="button" aria-label="Close filters" className="absolute inset-0 bg-ink-950/50 backdrop-blur-[2px]" onClick={() => setSheet(false)} />
          <div className="absolute inset-x-0 bottom-0 flex max-h-[88dvh] flex-col rounded-t-3xl bg-white shadow-lift animate-fade-up">
            <div className="flex items-center justify-between border-b border-ink-100 px-5 py-4">
              <h2 className="text-lg font-bold text-ink-900">Filters</h2>
              <div className="flex items-center gap-2">
                {activeCount > 0 && (
                  <button type="button" onClick={() => setF(empty)} className="h-10 px-2 text-sm font-semibold text-brand-600">
                    Clear all
                  </button>
                )}
                <button type="button" onClick={() => setSheet(false)} aria-label="Close" className="grid h-10 w-10 place-items-center rounded-full bg-ink-100 text-ink-700">
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto px-5 py-5">{panel}</div>
            <div className="border-t border-ink-100 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <Button className="w-full" size="lg" onClick={() => setSheet(false)}>
                {`Show ${shown.length} ${shown.length === 1 ? "stay" : "stays"}`}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function HotelCard({ x, query, nights }: { x: PricedHotel; query: string; nights: number }) {
  const { h } = x;
  const href = `/hotels/${encodeURIComponent(h.id)}?${query}`;
  const freeCancel = h.tags.includes("Free cancellation");
  const otherTags = h.tags.filter((t) => t !== "Free cancellation");
  // Resting on a card for a moment fetches its room prices, so the hotel page opens without waiting.
  let hover: ReturnType<typeof setTimeout> | undefined;
  const warm = () => {
    clearTimeout(hover);
    hover = setTimeout(() => prefetchSearch("hotel-detail", query, h.id), 350);
  };
  return (
    <article
      onPointerEnter={warm}
      onPointerLeave={() => clearTimeout(hover)}
      onFocus={warm}
      className="group relative flex flex-col overflow-hidden rounded-2xl border border-ink-100 bg-white shadow-soft transition hover:-translate-y-0.5 hover:shadow-lift sm:flex-row">
      {/* The hotel name's link stretches over the whole card, so the photo needs no link of its own. */}
      <div className="relative h-48 shrink-0 overflow-hidden sm:h-auto sm:w-64 lg:w-72">
        <Picture src={h.image} variant={h.art} alt={`${h.name}, ${h.city}`} className="h-full w-full transition duration-500 group-hover:scale-[1.03]" />
        <span className="absolute left-3 top-3 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-bold text-ink-800 shadow-sm backdrop-blur">{h.propertyType}</span>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-3 p-4 sm:p-5 md:flex-row md:gap-5">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <Stars n={h.stars} />
          </div>
          <h3 className="mt-1 text-lg font-bold leading-snug text-ink-900">
            <Link href={href} className="after:absolute after:inset-0 hover:text-brand-700 focus:outline-none">
              {h.name}
            </Link>
          </h3>
          <p className="mt-1 flex items-center gap-1 text-sm text-ink-500">
            <MapPin className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{placeLine(h.area, h.city)}</span>
          </p>
          {h.rating > 0 && (
            <div className="mt-2.5">
              <RatingPill rating={h.rating} reviews={h.reviews} />
            </div>
          )}
          <div className="mt-3 flex flex-wrap gap-1.5">
            {freeCancel && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                <BadgeCheck className="h-3.5 w-3.5" /> Free cancellation
              </span>
            )}
            {otherTags.map((t) => (
              <span key={t} className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-700">
                {t === "Breakfast included" && <Coffee className="h-3.5 w-3.5" />}
                {t}
              </span>
            ))}
          </div>
          <ul className="mt-3 hidden flex-wrap gap-x-4 gap-y-1.5 text-xs text-ink-500 sm:flex">
            {h.amenities.filter((a) => !isNegativeTrait(a)).slice(0, 5).map((a) => (
              <li key={a} className="flex items-center gap-1.5">
                <AmenityIcon name={a} className="h-3.5 w-3.5 text-ink-400" />
                {a}
              </li>
            ))}
            {h.amenities.filter((a) => !isNegativeTrait(a)).length > 5 && <li className="font-medium text-ink-400">{`+${h.amenities.filter((a) => !isNegativeTrait(a)).length - 5} more`}</li>}
          </ul>
        </div>
        <div className="flex items-end justify-between gap-3 border-t border-dashed border-ink-200 pt-3 md:w-44 md:flex-col md:items-end md:justify-end md:border-l md:border-t-0 md:pl-5 md:pt-0">
          <div className="md:text-right">
            <p className="text-2xl font-extrabold tracking-tight text-ink-900 tabular">{money(x.perNight)}</p>
            <p className="text-xs text-ink-500">per night</p>
            <p className="mt-1 text-xs font-medium text-ink-600 tabular">
              {`${money(x.total)} total · ${nights} ${nights > 1 ? "nights" : "night"}`}
            </p>
            <p className="text-[11px] text-ink-400">incl. taxes</p>
          </div>
          <span className={buttonClass("primary", "md", "relative z-10 pointer-events-none md:mt-3 md:w-full")}>
            View rooms <ChevronRight className="h-4 w-4" />
          </span>
        </div>
      </div>
    </article>
  );
}

function FilterGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset>
      <legend className="mb-3 text-xs font-bold uppercase tracking-wide text-ink-500">{title}</legend>
      <div className="space-y-1">{children}</div>
    </fieldset>
  );
}

function CheckRow({ checked, onChange, label, count }: { checked: boolean; onChange: (v: boolean) => void; label: string; count?: number }) {
  return (
    <label className="flex min-h-10 cursor-pointer items-center gap-3 rounded-lg px-1 text-sm text-ink-700 hover:bg-ink-50">
      <input type="checkbox" className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span
        aria-hidden
        className={cn(
          "grid h-5 w-5 shrink-0 place-items-center rounded-md border transition peer-focus-visible:ring-4 peer-focus-visible:ring-brand-500/20",
          checked ? "border-brand-600 bg-brand-600 text-white" : "border-ink-300 bg-white",
        )}
      >
        {checked && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
      </span>
      <span className="flex-1">{label}</span>
      {count != null && <span className="text-xs text-ink-400 tabular">{count}</span>}
    </label>
  );
}

function count(xs: string[]) {
  const m: Record<string, number> = {};
  for (const x of xs) m[x] = (m[x] ?? 0) + 1;
  return m;
}
