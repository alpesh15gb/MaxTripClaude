"use client";
import { BadgeCheck, Briefcase, ChevronDown, Clock3, Luggage, Plane, RefreshCw, Utensils, XCircle } from "lucide-react";
import { AirlineLogo, Spinner } from "@/components/ui";
import { cn, fmtDate, fmtTime, minutesToDuration, money } from "@/lib/format";
import { stopsLabel, type VFare, type VFlight, type VLeg, laterWays } from "./model";

export function paxNote(pax: number) {
  return pax > 1 ? `for ${pax} travellers` : "per traveller";
}

function Times({ f, size = "lg" }: { f: VLeg; size?: "lg" | "sm" }) {
  const via = f.segments.slice(0, -1).map((s) => s.to);
  const big = size === "lg";
  return (
    <div className="flex min-w-0 items-center gap-3">
      <div className="shrink-0">
        <p className={cn("font-extrabold tracking-tight text-ink-900 tabular", big ? "text-xl sm:text-2xl" : "text-base")}>{fmtTime(f.depart)}</p>
        <p className={cn("font-semibold text-ink-500", big ? "text-xs" : "text-[11px]")}>{f.segments[0].from}</p>
      </div>
      <div className="min-w-0 flex-1 text-center">
        <p className={cn("font-semibold text-ink-500", big ? "text-xs" : "text-[11px]")}>{minutesToDuration(f.durationMin)}</p>
        <div className="relative my-1 h-px bg-ink-200">
          <span className="absolute -top-[3px] left-0 h-[7px] w-[7px] rounded-full border border-ink-300 bg-white" />
          {f.stops > 0 &&
            (via.length ? via : [""]).map((v, i) => (
              <span key={v + i} className="absolute -top-[3px] h-[7px] w-[7px] -translate-x-1/2 rounded-full bg-accent-500 ring-2 ring-white" style={{ left: `${((i + 1) / (Math.max(1, via.length) + 1)) * 100}%` }} />
            ))}
          <Plane className="absolute -top-[7px] right-0 h-3.5 w-3.5 rotate-45 text-ink-400" aria-hidden />
        </div>
        <p className={cn("truncate font-semibold", big ? "text-xs" : "text-[11px]", f.stops ? "text-accent-600" : "text-emerald-600")}>
          {stopsLabel(f.stops)}
          {via.length > 0 && big && <span className="font-medium text-ink-500"> via {via.join(", ")}</span>}
          {via.length > 0 && !big && <span className="hidden font-medium text-ink-500 sm:inline"> · {via.join(", ")}</span>}
        </p>
      </div>
      <div className="shrink-0 text-right">
        <p className={cn("font-extrabold tracking-tight text-ink-900 tabular", big ? "text-xl sm:text-2xl" : "text-base")}>
          {fmtTime(f.arrive)}
          {f.dayDiff > 0 && <sup className="ml-0.5 text-[10px] font-bold text-accent-600">+{f.dayDiff}</sup>}
        </p>
        <p className={cn("font-semibold text-ink-500", big ? "text-xs" : "text-[11px]")}>{f.segments[f.segments.length - 1].to}</p>
      </div>
    </div>
  );
}

function Way({ label, leg }: { label: string; leg: VLeg }) {
  return (
    <div>
      <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-ink-500">
        {label} · {fmtDate(leg.depart.slice(0, 10))}
      </p>
      <Times f={leg} />
    </div>
  );
}

/** "Departs from DXN, not DEL" when a result uses a different airport from the search. */
export function otherAirportNote(f: VLeg, expect?: { from: string; to: string }) {
  if (!expect || f.segments.length === 0) return null;
  const from = f.segments[0].from;
  const to = f.segments[f.segments.length - 1].to;
  const parts: string[] = [];
  if (expect.from && from && from !== expect.from) parts.push(`departs from ${from}, not ${expect.from}`);
  if (expect.to && to && to !== expect.to) parts.push(`lands at ${to}, not ${expect.to}`);
  return parts.length ? `Other airport: this flight ${parts.join(" and ")}.` : null;
}

/** The same in a few words, for the narrow round-trip columns: "From HDO, not DEL". */
function airportTag(f: VLeg, expect: { from: string; to: string }) {
  const from = f.segments[0].from;
  const to = f.segments[f.segments.length - 1].to;
  return [from !== expect.from && `From ${from}, not ${expect.from}`, to !== expect.to && `To ${to}, not ${expect.to}`].filter(Boolean).join(" · ");
}

function flightNos(f: VFlight) {
  return [f, ...laterWays(f)].flatMap((w) => w.segments).map((s) => s.flightNo).join(" · ");
}

export function FlightCard({
  f,
  pax,
  open,
  onToggle,
  onDetails,
  renderFares,
  badge,
  expect,
  expectLater,
}: {
  f: VFlight;
  pax: number;
  open: boolean;
  onToggle: () => void;
  onDetails: () => void;
  renderFares: () => React.ReactNode;
  badge?: string | null;
  /** The airports the traveller searched, to flag a flight from or to a nearby airport. */
  expect?: { from: string; to: string };
  /** Multi-city: the airports of the flights after the first. */
  expectLater?: { from: string; to: string }[];
}) {
  const wanted = expectLater ?? (expect ? [{ from: expect.to, to: expect.from }] : []);
  const airportNote = otherAirportNote(f, expect) ?? laterWays(f).map((w, i) => otherAirportNote(w, wanted[i])).find(Boolean) ?? null;
  const note = f.back ? `round trip ${paxNote(pax)}` : f.more ? `${f.more.length + 1} flights ${paxNote(pax)}` : paxNote(pax);
  const refundable = f.fares.some((x) => x.refundable);
  const seats = f.fares[0]?.seatsLeft;
  const meal = f.fares[0]?.mealIncluded;
  return (
    <article className={cn("overflow-hidden rounded-2xl border bg-white shadow-soft transition", open ? "border-brand-300 shadow-lift" : "border-ink-100 hover:border-ink-200")}>
      {badge && <p className="bg-gradient-to-r from-emerald-50 to-transparent px-4 py-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-700 sm:px-5">{badge}</p>}
      {airportNote && <p className="border-b border-amber-100 bg-amber-50 px-4 py-1.5 text-xs font-semibold text-amber-800 sm:px-5">{airportNote}</p>}
      <div className="grid items-center gap-4 p-4 sm:grid-cols-[12rem_minmax(0,1fr)_auto] sm:gap-6 sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <AirlineLogo code={f.airline} size={40} />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-ink-900">{f.mixedCarriers ? "Multiple airlines" : f.airlineName}</p>
              <p className="truncate text-xs text-ink-500">{flightNos(f)}</p>
            </div>
          </div>
          <div className="text-right sm:hidden">
            <p className="text-lg font-extrabold text-ink-900 tabular">{money(f.price)}</p>
            <p className="text-[11px] text-ink-500">{note}</p>
          </div>
        </div>
        {f.back || f.more ? (
          <div className="min-w-0 space-y-4">
            {[f, ...laterWays(f)].map((w, i) => (
              <Way key={i} label={f.more ? `Flight ${i + 1}` : i ? "Return" : "Departure"} leg={w} />
            ))}
          </div>
        ) : (
          <Times f={f} />
        )}
        <div className="hidden min-w-36 text-right sm:block">
          <p className="text-2xl font-extrabold tracking-tight text-ink-900 tabular">{money(f.price)}</p>
          <p className="text-xs text-ink-500">{note}</p>
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={open}
            className={cn(
              "mt-2 inline-flex h-10 items-center gap-1.5 rounded-xl px-5 text-sm font-bold transition",
              open ? "bg-brand-50 text-brand-700 hover:bg-brand-100" : "bg-brand-600 text-white shadow-glow hover:bg-brand-700",
            )}
          >
            {open ? "Hide fares" : "Select"}
            <ChevronDown className={cn("h-4 w-4 transition", open && "rotate-180")} aria-hidden />
          </button>
        </div>
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-dashed border-ink-100 px-4 py-2 sm:px-5">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold sm:text-xs">
          {refundable ? (
            <span className="inline-flex items-center gap-1 text-emerald-700"><BadgeCheck className="h-3.5 w-3.5" aria-hidden />Refundable fares</span>
          ) : (
            <span className="inline-flex items-center gap-1 text-ink-500"><XCircle className="h-3.5 w-3.5" aria-hidden />Non-refundable</span>
          )}
          {meal && <span className="hidden items-center gap-1 text-ink-600 sm:inline-flex"><Utensils className="h-3.5 w-3.5" aria-hidden />Free meal</span>}
          {seats != null && seats <= 5 && <span className="text-accent-600">Only {seats} seat{seats > 1 ? "s" : ""} left</span>}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button type="button" onClick={onDetails} className="h-9 rounded-lg px-2.5 text-xs font-bold text-brand-700 hover:bg-brand-50">
            Flight details
          </button>
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={open}
            className={cn("inline-flex h-9 items-center gap-1 rounded-lg px-3 text-xs font-bold sm:hidden", open ? "bg-brand-50 text-brand-700" : "bg-brand-600 text-white")}
          >
            {open ? "Hide" : "Select"}
            <ChevronDown className={cn("h-3.5 w-3.5 transition", open && "rotate-180")} aria-hidden />
          </button>
        </div>
      </div>
      {open && <div className="animate-fade-up border-t border-ink-100 bg-ink-50/60 p-3 sm:p-4">{renderFares()}</div>}
    </article>
  );
}

export function FareFacts({ fare, dense }: { fare: VFare; dense?: boolean }) {
  const cancel = !fare.refundable ? "Non-refundable" : fare.cancelFee === 0 ? "Free cancellation" : fare.cancelFee != null ? `Cancellation fee ${money(fare.cancelFee)}` : "Refundable, airline charges apply";
  const change = fare.changeFee === 0 ? "Free date change" : fare.changeFee != null ? `Date change ${money(fare.changeFee)}` : "Date change as per airline";
  const rows = [
    { icon: <Briefcase className="h-3.5 w-3.5" />, t: `Cabin bag ${fare.cabinBaggage}`, ok: true },
    { icon: <Luggage className="h-3.5 w-3.5" />, t: `Check-in ${fare.checkinBaggage}`, ok: true },
    { icon: fare.refundable ? <BadgeCheck className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />, t: cancel, ok: fare.refundable },
    { icon: <RefreshCw className="h-3.5 w-3.5" />, t: change, ok: fare.changeFee === 0 },
    { icon: <Utensils className="h-3.5 w-3.5" />, t: fare.mealIncluded ? "Complimentary meal" : "Meals for purchase", ok: !!fare.mealIncluded },
  ];
  return (
    <ul className={cn("space-y-1.5", dense ? "text-[11px]" : "text-xs")}>
      {rows.map((r) => (
        <li key={r.t} className={cn("flex items-center gap-2", r.ok ? "text-ink-700" : "text-ink-500")}>
          <span className={r.ok ? "text-emerald-600" : "text-ink-400"}>{r.icon}</span>
          {r.t}
        </li>
      ))}
    </ul>
  );
}

/** Fare family picker inside an expanded one-way card. Each fare books straight away. */
export function FareOptions({
  f,
  pax,
  pendingId,
  disabled,
  formAction,
  searchJson,
  onSubmitFare,
}: {
  f: VFlight;
  pax: number;
  pendingId: string | null;
  disabled: boolean;
  formAction: (fd: FormData) => void;
  searchJson: string;
  onSubmitFare: (fareId: string) => void;
}) {
  const base = f.fares[0]?.price ?? 0;
  return (
    <div>
      <p className="mb-2.5 px-1 text-xs font-bold uppercase tracking-wider text-ink-500">Choose your fare</p>
      <ul
        className={cn(
          "relative -mx-3 flex snap-x snap-mandatory gap-3 overflow-x-auto px-3 pb-1 scrollbar-none sm:mx-0 sm:grid sm:overflow-visible sm:px-0",
          f.fares.length === 1 ? "sm:max-w-sm sm:grid-cols-1" : f.fares.length === 2 ? "sm:grid-cols-2" : "sm:grid-cols-3",
        )}
      >
        {f.fares.map((fare, i) => (
          <li key={fare.id} className={cn("shrink-0 snap-start sm:w-auto", f.fares.length === 1 ? "w-full" : "w-[78%]")}>
            <div className={cn("flex h-full flex-col rounded-xl border bg-white p-4", i === 0 ? "border-ink-200" : "border-ink-100")}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-extrabold text-ink-900">{fare.fareType}</p>
                  {i === 0 ? <p className="text-[11px] font-semibold text-emerald-600">Lowest fare</p> : <p className="text-[11px] font-semibold text-ink-500">+{money(fare.price - base)}</p>}
                </div>
                <div className="text-right">
                  <p className="text-lg font-extrabold text-ink-900 tabular">{money(fare.price)}</p>
                  <p className="text-[11px] text-ink-500">{paxNote(pax)}</p>
                </div>
              </div>
              <div className="my-3 h-px bg-ink-100" />
              <FareFacts fare={fare} />
              {fare.seatsLeft != null && fare.seatsLeft <= 5 && (
                <p className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold text-accent-600">
                  <Clock3 className="h-3 w-3" aria-hidden />
                  {fare.seatsLeft} seat{fare.seatsLeft > 1 ? "s" : ""} left at this price
                </p>
              )}
              <form action={formAction} onSubmit={() => onSubmitFare(fare.id)} className="mt-auto pt-4">
                <input type="hidden" name="product" value="FLIGHT" />
                <input type="hidden" name="search" value={searchJson} />
                <input type="hidden" name="priceIds" value={fare.id} />
                <button
                  type="submit"
                  disabled={disabled}
                  aria-busy={pendingId === fare.id}
                  className={cn(
                    "inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-bold transition disabled:opacity-60",
                    i === 0 ? "bg-accent-500 text-white hover:bg-accent-600" : "bg-brand-600 text-white hover:bg-brand-700",
                  )}
                >
                  {pendingId === fare.id ? (
                    <>
                      <Spinner className="h-4 w-4" /> Holding your fare…
                    </>
                  ) : (
                    "Book now"
                  )}
                </button>
              </form>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Compact selectable row used in the two-column round-trip layout. */
export function LegRow({
  f,
  selected,
  fareId,
  onSelect,
  onFare,
  onDetails,
  expect,
}: {
  f: VFlight;
  expect?: { from: string; to: string };
  selected: boolean;
  fareId: string | null;
  onSelect: () => void;
  onFare: (id: string) => void;
  onDetails: () => void;
}) {
  const fare = f.fares.find((x) => x.id === fareId) ?? f.fares[0];
  return (
    <div className={cn("rounded-2xl border bg-white transition", selected ? "border-brand-500 shadow-lift ring-1 ring-brand-500" : "border-ink-100 shadow-soft hover:border-ink-200")}>
      <button type="button" onClick={onSelect} aria-pressed={selected} className="block w-full p-3 text-left sm:p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className={cn("grid h-4.5 w-4.5 shrink-0 place-items-center rounded-full border-2", selected ? "border-brand-600" : "border-ink-300")}>
              {selected && <span className="h-2 w-2 rounded-full bg-brand-600" />}
            </span>
            <span className="hidden sm:block"><AirlineLogo code={f.airline} size={28} /></span>
            <span className="truncate text-xs font-bold text-ink-800 sm:text-sm">{f.mixedCarriers ? "Multiple" : f.airlineName}</span>
          </div>
          <span className="shrink-0 text-sm font-extrabold text-ink-900 tabular sm:text-base">{money(selected ? fare.price : f.price)}</span>
        </div>
        <div className="mt-2.5">
          <Times f={f} size="sm" />
        </div>
      </button>
      <div className="flex items-center justify-between border-t border-dashed border-ink-100 px-3 py-1 sm:px-4">
        {otherAirportNote(f, expect) ? (
          <span className="truncate text-[11px] font-semibold text-amber-700" title={otherAirportNote(f, expect) ?? undefined}>{airportTag(f, expect!)}</span>
        ) : (
          <span className="truncate text-[11px] font-semibold text-ink-500">{f.fares.some((x) => x.refundable) ? "Refundable options" : "Non-refundable"}</span>
        )}
        <button type="button" onClick={onDetails} className="h-8 shrink-0 rounded-lg px-2 text-[11px] font-bold text-brand-700 hover:bg-brand-50">
          Details
        </button>
      </div>
      {selected && f.fares.length > 1 && (
        <div className="border-t border-ink-100 bg-ink-50/60 p-2.5 sm:p-3">
          <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-ink-500">Fare type</p>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Fare type">
            {f.fares.map((x) => (
              <button
                key={x.id}
                type="button"
                role="radio"
                aria-checked={x.id === fare.id}
                onClick={() => onFare(x.id)}
                className={cn(
                  "rounded-lg border px-2 py-1.5 text-left text-[11px] font-semibold transition sm:px-2.5",
                  x.id === fare.id ? "border-brand-500 bg-white text-brand-700" : "border-ink-200 bg-white text-ink-600 hover:border-ink-300",
                )}
              >
                <span className="block">{x.fareType}</span>
                <span className="block font-extrabold tabular">{money(x.price)}</span>
              </button>
            ))}
          </div>
          <p className="mt-2 text-[11px] text-ink-500">
            {fare.checkinBaggage} check-in · {fare.refundable ? (fare.cancelFee === 0 ? "free cancellation" : "refundable, airline charges apply") : "non-refundable"}
          </p>
        </div>
      )}
    </div>
  );
}
