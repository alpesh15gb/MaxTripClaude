"use client";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import { useSessionState } from "@/lib/use-session-state";
import { ArrowRight, Clock3, IndianRupee, SlidersHorizontal, Sparkles, Sunrise } from "lucide-react";
import { startBookingAction } from "@/app/actions/booking";
import { Alert, AirlineLogo, EmptyState, Spinner } from "@/components/ui";
import { returnPairOk, type FlightSearch } from "@/lib/providers/types";
import { cn, fmtDate, fmtTime, minutesToDuration, money } from "@/lib/format";
import { FareOptions, FlightCard, LegRow, paxNote } from "./flight-card";
import { FlightDetails, Sheet } from "./flight-details";
import { activeCount, applyFilters, EMPTY_FILTERS, FilterPanel, type FlightFilters } from "./filters";
import { mostStops, totalMinutes, type VFlight } from "./model";

type SortKey = "best" | "cheapest" | "fastest" | "earliest";
const PAGE = 25;

function sortList(list: VFlight[], key: SortKey) {
  const out = [...list];
  if (key === "cheapest") return out.sort((a, b) => a.price - b.price || totalMinutes(a) - totalMinutes(b));
  if (key === "fastest") return out.sort((a, b) => totalMinutes(a) - totalMinutes(b) || a.price - b.price);
  if (key === "earliest") return out.sort((a, b) => a.depart.localeCompare(b.depart));
  const minP = Math.min(...list.map((x) => x.price)) || 1;
  const minD = Math.min(...list.map(totalMinutes)) || 1;
  const score = (x: VFlight) => x.price / minP + (totalMinutes(x) / minD) * 0.7 + mostStops(x) * 0.15;
  return out.sort((a, b) => score(a) - score(b));
}

const NONE: VFlight[][] = [];

export function FlightResults({
  q,
  onward,
  ret,
  cities,
  legs = NONE,
  legTitles = [],
}: {
  q: FlightSearch;
  onward: VFlight[];
  ret: VFlight[];
  cities: { from: string; to: string };
  /** Multi-city priced flight by flight: the choices for each, with a title for each. */
  legs?: VFlight[][];
  legTitles?: string[];
}) {
  const router = useRouter();
  // Round trips are two lists to pick from, or one list where each fare covers both ways (international).
  const roundTrip = !!q.returnDate && ret.length > 0;
  const byLeg = legs.length > 0;
  const multiCombo = !byLeg && !!q.legs;
  const backs = useMemo(() => onward.flatMap((x) => (x.back ? [x.back] : [])), [onward]);
  const pax = q.pax.adults + q.pax.children + q.pax.infants;
  const searchJson = useMemo(() => JSON.stringify(q), [q]);
  const all = useMemo(() => [...onward, ...ret, ...legs.flat()], [onward, ret, legs]);

  const keepKey = `mt:fr:${searchJson}`;
  const [sort, setSort] = useSessionState<SortKey>(`${keepKey}:sort`, roundTrip || byLeg ? "cheapest" : "best");
  const [filters, setFilters] = useSessionState<FlightFilters>(`${keepKey}:filters`, { ...EMPTY_FILTERS, stops: q.directOnly ? [0] : [] });
  const [sheet, setSheet] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [detail, setDetail] = useState<VFlight | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [state, formAction, isPending] = useActionState(startBookingAction, undefined);
  const alertRef = useRef<HTMLDivElement>(null);

  // Round trip picks: default to the cheapest flight each way.
  const cheapestOf = (l: VFlight[]) => [...l].sort((a, b) => a.price - b.price)[0];
  const [pickO, setPickO] = useState(() => ({ id: cheapestOf(onward)?.id ?? "", fare: cheapestOf(onward)?.fares[0]?.id ?? "" }));
  const [pickR, setPickR] = useState(() => {
    // The cheapest one that leaves after the picked flight has landed, when there is one.
    const landed = cheapestOf(onward)?.arrive ?? "";
    const r = cheapestOf(ret.filter((x) => x.depart > landed)) ?? cheapestOf(ret);
    // Its cheapest fare that can be bought with the one picked on the way out.
    const out = cheapestOf(onward)?.fares[0]?.returnPair;
    return { id: r?.id ?? "", fare: (r?.fares.find((f) => returnPairOk(out, f.returnPair)) ?? r?.fares[0])?.id ?? "" };
  });

  // Multi-city picks: the cheapest flight for each that leaves after the one before has landed.
  const [picks, setPicks] = useState(() => {
    let landed = "";
    return legs.map((list) => {
      const f = cheapestOf(list.filter((x) => x.depart > landed)) ?? cheapestOf(list);
      landed = f?.arrive ?? landed;
      return { id: f?.id ?? "", fare: f?.fares[0]?.id ?? "" };
    });
  });

  useEffect(() => {
    if (state?.error) {
      setPendingId(null);
      alertRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [state]);

  const fOnward = useMemo(() => sortList(applyFilters(onward, filters, "onward"), sort), [onward, filters, sort]);
  const fReturn = useMemo(() => sortList(applyFilters(ret, filters, "return"), sort), [ret, filters, sort]);
  const fLegs = useMemo(() => legs.map((list) => sortList(applyFilters(list, filters, "onward"), sort)), [legs, filters, sort]);
  const showing = fOnward.length + fReturn.length + fLegs.reduce((a, l) => a + l.length, 0);
  const n = activeCount(filters);

  const base = applyFilters(byLeg ? legs[0] : onward, filters, "onward");
  const stats = {
    best: base.length ? sortList(base, "best")[0] : null,
    cheapest: base.length ? sortList(base, "cheapest")[0] : null,
    fastest: base.length ? sortList(base, "fastest")[0] : null,
    earliest: base.length ? sortList(base, "earliest")[0] : null,
  };
  const cheapestId = stats.cheapest?.id;
  const fastestId = stats.fastest?.id;

  const tabs: { key: SortKey; label: string; icon: React.ReactNode; sub: string | null }[] = [
    { key: "best", label: "Best", icon: <Sparkles className="h-4 w-4" />, sub: stats.best ? `${money(stats.best.price)} · ${minutesToDuration(totalMinutes(stats.best))}` : null },
    { key: "cheapest", label: "Cheapest", icon: <IndianRupee className="h-4 w-4" />, sub: stats.cheapest ? money(stats.cheapest.price) : null },
    { key: "fastest", label: "Fastest", icon: <Clock3 className="h-4 w-4" />, sub: stats.fastest ? minutesToDuration(totalMinutes(stats.fastest)) : null },
    { key: "earliest", label: "Earliest", icon: <Sunrise className="h-4 w-4" />, sub: stats.earliest ? fmtTime(stats.earliest.depart) : null },
  ];

  const filterPanel = (
    <FilterPanel all={all} onward={byLeg ? all : onward} ret={roundTrip ? ret : backs} value={filters} onChange={(f) => { setFilters(f); setLimit(PAGE); }} roundTrip={roundTrip || backs.length > 0} fromCode={q.from} toCode={q.to} />
  );

  const selO = onward.find((x) => x.id === pickO.id);
  const selR = ret.find((x) => x.id === pickR.id);
  const fareO = selO?.fares.find((x) => x.id === pickO.fare) ?? selO?.fares[0];
  const fareR = selR?.fares.find((x) => x.id === pickR.fare) ?? selR?.fares[0];
  const unpaired = !!fareO && !!fareR && !returnPairOk(fareO.returnPair, fareR.returnPair);
  const overlap = roundTrip && !!selO && !!selR && selR.depart <= selO.arrive;
  const total = (fareO?.price ?? 0) + (fareR?.price ?? 0);

  const chosen = legs.map((list, i) => {
    const f = list.find((x) => x.id === picks[i]?.id);
    return { f, fare: f?.fares.find((x) => x.id === picks[i]?.fare) ?? f?.fares[0] };
  });
  // The first flight that leaves before the one ahead of it lands.
  const clash = chosen.findIndex((c, i) => i > 0 && !!c.f && !!chosen[i - 1].f && c.f.depart <= chosen[i - 1].f!.arrive);
  const legsTotal = chosen.reduce((a, c) => a + (c.fare?.price ?? 0), 0);

  return (
    <div className="mt-5 grid gap-6 lg:grid-cols-[17.5rem_minmax(0,1fr)]">
      {/* Desktop filters */}
      <aside className="hidden lg:block" aria-label="Filters">
        <div className={cn("sticky top-20 overflow-y-auto rounded-2xl scrollbar-thin border border-ink-100 bg-white p-5 shadow-soft", roundTrip || byLeg ? "max-h-[calc(100dvh-12rem)]" : "max-h-[calc(100dvh-6rem)]")}>
          <div className="mb-5 flex items-center justify-between">
            <p className="text-base font-extrabold text-ink-900">Filters</p>
            {n > 0 && (
              <button type="button" onClick={() => setFilters(EMPTY_FILTERS)} className="text-xs font-bold text-brand-700 hover:underline">
                Clear all ({n})
              </button>
            )}
          </div>
          {filterPanel}
        </div>
      </aside>

      <div className="min-w-0">
        {/* Sort + mobile filter button */}
        <div className="sticky top-16 z-20 -mx-4 bg-ink-50/95 px-4 py-2 sm:mx-0 sm:px-0 lg:static lg:bg-transparent lg:p-0">
          <div className="flex items-stretch gap-2">
            <button
              type="button"
              onClick={() => setSheet(true)}
              className="relative inline-flex shrink-0 items-center gap-2 rounded-xl border border-ink-200 bg-white px-3 text-sm font-bold text-ink-800 shadow-soft lg:hidden"
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden />
              <span className="hidden sm:inline">Filters</span>
              {n > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-brand-600 px-1 text-[11px] text-white">{n}</span>}
            </button>
            <div role="tablist" aria-label="Sort flights" className="flex min-w-0 flex-1 gap-1 overflow-x-auto rounded-2xl border border-ink-100 bg-white p-1 shadow-soft scrollbar-none">
              {tabs.map((t) => (
                <button
                  key={t.key}
                  role="tab"
                  type="button"
                  aria-selected={sort === t.key}
                  onClick={() => setSort(t.key)}
                  className={cn(
                    "flex min-w-[6.5rem] flex-1 items-center gap-2.5 rounded-xl px-3 py-2 text-left transition",
                    sort === t.key ? "bg-brand-600 text-white shadow-glow" : "text-ink-700 hover:bg-ink-50",
                  )}
                >
                  <span className={cn("hidden h-8 w-8 shrink-0 place-items-center rounded-lg sm:grid", sort === t.key ? "bg-white/15" : "bg-ink-100 text-ink-500")}>{t.icon}</span>
                  <span className="min-w-0">
                    <span className="block text-sm font-bold">{t.label}</span>
                    <span className={cn("block truncate text-[11px] font-semibold tabular", sort === t.key ? "text-white/80" : "text-ink-500")}>{t.sub ?? "—"}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {state?.error && (
          <div ref={alertRef} className="mt-4">
            <Alert tone="error" title="We couldn't hold that fare">
              <span>{state.error} </span>
              <button type="button" onClick={() => router.refresh()} className="font-bold underline underline-offset-2">
                Refresh fares
              </button>
            </Alert>
          </div>
        )}

        {n > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-ink-500">
              Showing {showing} of {all.length} flights
            </span>
            <button type="button" onClick={() => setFilters(EMPTY_FILTERS)} className="rounded-full bg-white px-2.5 py-1 font-bold text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50">
              Clear filters
            </button>
          </div>
        )}

        {byLeg ? (
          <>
            <div className="mt-4 grid grid-cols-2 gap-2 sm:gap-4">
              {fLegs.map((list, i) => (
                <Leg
                  key={i}
                  title={legTitles[i]}
                  date={q.legs![i].date}
                  list={list}
                  pick={picks[i]}
                  expect={q.legs![i]}
                  onPick={(p) => setPicks((all) => all.map((old, at) => (at === i ? p : old)))}
                  onDetails={setDetail}
                  onClear={() => setFilters(EMPTY_FILTERS)}
                />
              ))}
            </div>
            <div className="h-28" aria-hidden />
            <div data-results-bar className="fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-ink-900 pb-[env(safe-area-inset-bottom)] text-white shadow-[0_-10px_40px_-10px_rgb(19_23_47/0.5)]">
              {clash > 0 && (
                <p role="alert" className="container-page pt-3 text-sm font-semibold text-amber-300">
                  Flight {clash + 1} leaves before flight {clash} lands. Please pick a later one.
                </p>
              )}
              <form action={formAction} className="container-page flex items-center gap-3 py-3 sm:gap-6">
                <input type="hidden" name="product" value="FLIGHT" />
                <input type="hidden" name="search" value={searchJson} />
                <input type="hidden" name="priceIds" value={chosen.map((c) => c.fare?.id ?? "").join(",")} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs text-white/70">{chosen.map((c) => (c.f ? `${fmtTime(c.f.depart)}–${fmtTime(c.f.arrive)}` : "—")).join(" · ")}</p>
                  <p className="text-[11px] text-white/60">{chosen.length} flights</p>
                </div>
                <div className="text-right">
                  <p className="text-lg font-extrabold tabular md:text-2xl">{money(legsTotal)}</p>
                  <p className="text-[11px] text-white/60 md:text-xs">Total {paxNote(pax)}</p>
                </div>
                <button
                  type="submit"
                  disabled={isPending || chosen.some((c) => !c.fare) || clash > 0}
                  aria-busy={isPending}
                  className="inline-flex h-12 shrink-0 items-center gap-2 rounded-xl bg-accent-500 px-5 text-sm font-bold text-white transition hover:bg-accent-600 disabled:opacity-70 sm:px-7"
                >
                  {isPending ? <Spinner className="h-4 w-4" /> : null}
                  {isPending ? "Holding fares…" : "Book now"}
                  {!isPending && <ArrowRight className="h-4 w-4" aria-hidden />}
                </button>
              </form>
            </div>
          </>
        ) : !roundTrip ? (
          <div className="mt-4 space-y-3">
            {fOnward.length === 0 ? (
              <NoMatch onClear={() => setFilters(EMPTY_FILTERS)} />
            ) : (
              fOnward.slice(0, limit).map((f) => (
                <FlightCard
                  key={f.id}
                  f={f}
                  pax={pax}
                  open={openId === f.id}
                  onToggle={() => setOpenId((o) => (o === f.id ? null : f.id))}
                  onDetails={() => setDetail(f)}
                  badge={f.id === cheapestId ? "Cheapest" : f.id === fastestId ? "Fastest" : null}
                  expect={{ from: q.from, to: q.to }}
                  expectLater={multiCombo ? q.legs!.slice(1) : undefined}
                  renderFares={() => (
                    <FareOptions f={f} pax={pax} pendingId={pendingId} disabled={isPending} formAction={formAction} searchJson={searchJson} onSubmitFare={setPendingId} />
                  )}
                />
              ))
            )}
            {fOnward.length > limit && (
              <button type="button" onClick={() => setLimit((l) => l + PAGE)} className="h-12 w-full rounded-2xl border border-ink-200 bg-white text-sm font-bold text-brand-700 hover:bg-brand-50">
                Show {Math.min(PAGE, fOnward.length - limit)} more flights
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="mt-4 grid grid-cols-2 gap-2 sm:gap-4">
              <Leg
                title={`${cities.from} → ${cities.to}`}
                date={q.date}
                list={fOnward}
                pick={pickO}
                expect={{ from: q.from, to: q.to }}
                onPick={setPickO}
                onDetails={setDetail}
                onClear={() => setFilters(EMPTY_FILTERS)}
              />
              <Leg
                title={`${cities.to} → ${cities.from}`}
                date={q.returnDate!}
                list={fReturn}
                pick={pickR}
                expect={{ from: q.to, to: q.from }}
                onPick={setPickR}
                onDetails={setDetail}
                onClear={() => setFilters(EMPTY_FILTERS)}
              />
            </div>
            <div className="h-28" aria-hidden />
            <div data-results-bar className="fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-ink-900 pb-[env(safe-area-inset-bottom)] text-white shadow-[0_-10px_40px_-10px_rgb(19_23_47/0.5)]">
              {!overlap && unpaired && (
                <p role="alert" className="container-page pt-3 text-sm font-semibold text-amber-300">
                  A Special Return fare only goes with its partner on the other flight. Pick two that go together, or another fare type.
                </p>
              )}
              {overlap && (
                <p role="alert" className="container-page pt-3 text-sm font-semibold text-amber-300">
                  This return flight leaves before you arrive. Please pick a later one.
                </p>
              )}
              <form action={formAction} className="container-page flex items-center gap-3 py-3 sm:gap-6">
                <input type="hidden" name="product" value="FLIGHT" />
                <input type="hidden" name="search" value={searchJson} />
                <input type="hidden" name="priceIds" value={`${fareO?.id ?? ""},${fareR?.id ?? ""}`} />
                <div className="hidden min-w-0 flex-1 items-center gap-4 md:flex">
                  <Pick label="Departure" f={selO} price={fareO?.price} fareType={fareO?.fareType} />
                  <span className="h-10 w-px bg-white/15" />
                  <Pick label="Return" f={selR} price={fareR?.price} fareType={fareR?.fareType} />
                </div>
                <div className="min-w-0 flex-1 md:hidden">
                  <p className="truncate text-xs text-white/70">
                    {selO ? `${fmtTime(selO.depart)}–${fmtTime(selO.arrive)}` : "—"} · {selR ? `${fmtTime(selR.depart)}–${fmtTime(selR.arrive)}` : "—"}
                  </p>
                  <p className="text-lg font-extrabold tabular">{money(total)}</p>
                  <p className="text-[11px] text-white/60">{paxNote(pax)}</p>
                </div>
                <div className="hidden text-right md:block">
                  <p className="text-2xl font-extrabold tabular">{money(total)}</p>
                  <p className="text-xs text-white/60">Total {paxNote(pax)}</p>
                </div>
                <button
                  type="submit"
                  disabled={isPending || !fareO || !fareR || overlap || unpaired}
                  aria-busy={isPending}
                  className="inline-flex h-12 shrink-0 items-center gap-2 rounded-xl bg-accent-500 px-5 text-sm font-bold text-white transition hover:bg-accent-600 disabled:opacity-70 sm:px-7"
                >
                  {isPending ? <Spinner className="h-4 w-4" /> : null}
                  {isPending ? "Holding fares…" : "Book now"}
                  {!isPending && <ArrowRight className="h-4 w-4" aria-hidden />}
                </button>
              </form>
            </div>
          </>
        )}
      </div>

      <Sheet
        open={sheet}
        onClose={() => setSheet(false)}
        title={n ? `Filters (${n})` : "Filters"}
        side="left"
        footer={
          <div className="flex gap-3">
            <button type="button" onClick={() => setFilters(EMPTY_FILTERS)} className="h-12 flex-1 rounded-xl border border-ink-200 text-sm font-bold text-ink-700">
              Clear all
            </button>
            <button type="button" onClick={() => setSheet(false)} className="h-12 flex-[2] rounded-xl bg-brand-600 text-sm font-bold text-white">
              Show {showing} flights
            </button>
          </div>
        }
      >
        <div className="p-5">{filterPanel}</div>
      </Sheet>
      <FlightDetails f={detail} cabin={q.cabin} onClose={() => setDetail(null)} />
    </div>
  );
}

function Leg({
  title,
  date,
  list,
  pick,
  expect,
  onPick,
  onDetails,
  onClear,
}: {
  title: string;
  date: string;
  list: VFlight[];
  pick: { id: string; fare: string };
  expect: { from: string; to: string };
  onPick: (p: { id: string; fare: string }) => void;
  onDetails: (f: VFlight) => void;
  onClear: () => void;
}) {
  const [limit, setLimit] = useState(PAGE);
  return (
    <section className="min-w-0" aria-label={title}>
      <div className="mb-2 rounded-xl bg-white px-3 py-2 ring-1 ring-ink-100 sm:px-4">
        <p className="truncate text-xs font-extrabold text-ink-900 sm:text-sm">{title}</p>
        <p className="text-[11px] text-ink-500 sm:text-xs">
          {fmtDate(date)} · {list.length} flights
        </p>
      </div>
      {list.length === 0 ? (
        <NoMatch onClear={onClear} compact />
      ) : (
        <div className="space-y-2">
          {list.slice(0, limit).map((f) => (
            <LegRow
              key={f.id}
              f={f}
              selected={pick.id === f.id}
              fareId={pick.id === f.id ? pick.fare : null}
              onSelect={() => onPick({ id: f.id, fare: pick.id === f.id ? pick.fare : f.fares[0].id })}
              onFare={(id) => onPick({ id: f.id, fare: id })}
              onDetails={() => onDetails(f)}
              expect={expect}
            />
          ))}
          {list.length > limit && (
            <button type="button" onClick={() => setLimit((l) => l + PAGE)} className="h-11 w-full rounded-xl border border-ink-200 bg-white text-xs font-bold text-brand-700 hover:bg-brand-50">
              Show more
            </button>
          )}
        </div>
      )}
    </section>
  );
}

function Pick({ label, f, price, fareType }: { label: string; f?: VFlight; price?: number; fareType?: string }) {
  if (!f) return <p className="text-sm text-white/60">Choose a {label.toLowerCase()} flight</p>;
  return (
    <div className="flex min-w-0 items-center gap-3">
      <AirlineLogo code={f.airline} size={36} />
      <div className="min-w-0">
        <p className="text-[11px] font-bold uppercase tracking-wider text-white/50">{label}</p>
        <p className="truncate text-sm font-bold">
          {fmtTime(f.depart)} → {fmtTime(f.arrive)} <span className="font-medium text-white/60">· {f.airlineName}</span>
        </p>
        <p className="truncate text-xs text-white/60">
          {fareType} · {money(price ?? f.price)}
        </p>
      </div>
    </div>
  );
}

function NoMatch({ onClear, compact }: { onClear: () => void; compact?: boolean }) {
  if (compact)
    return (
      <div className="rounded-2xl border border-dashed border-ink-200 bg-white p-4 text-center text-xs text-ink-500">
        No flights match.{" "}
        <button type="button" onClick={onClear} className="font-bold text-brand-700">
          Clear filters
        </button>
      </div>
    );
  return (
    <EmptyState
      icon={<SlidersHorizontal className="h-6 w-6" />}
      title="No flights match these filters"
      body="Loosen a filter or two to see more options."
      action={
        <button type="button" onClick={onClear} className="h-11 rounded-xl bg-brand-600 px-5 text-sm font-bold text-white">
          Clear all filters
        </button>
      }
    />
  );
}
