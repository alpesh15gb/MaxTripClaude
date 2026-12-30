// Read-only summary of what's being booked. Used on checkout and on the booking page.
import { BadgeCheck, BedDouble, CalendarDays, Car, Check, CircleX, Clock, Coffee, Luggage, MapPin, Plane, ShieldCheck, Users, Route, RefreshCw } from "lucide-react";
import type { Itinerary } from "@/lib/booking/types";
import type { FlightSegment } from "@/lib/providers/types";
import { CABIN_LABEL, isReturnSeg } from "@/lib/providers/types";
import { AirlineLogo, Stars } from "@/components/ui";
import { Picture } from "@/components/art";
import { CabArt, CAB_LABEL, TRIP_LABEL } from "@/components/cabs/cab-art";
import { cn, fmtDate, fmtTime, minutesToDuration, money, terminalLabel } from "@/lib/format";
import { roomInclusions } from "@/lib/hotels/text";
import { amountOnly } from "@/lib/insurance-text";

export function ItinerarySummary({ it, className }: { it: Itinerary; className?: string }) {
  return (
    <section className={cn("overflow-hidden rounded-2xl border border-ink-100 bg-white shadow-soft", className)}>
      {it.kind === "FLIGHT" && <FlightSummary it={it} />}
      {it.kind === "HOTEL" && <HotelSummaryCard it={it} />}
      {it.kind === "CAB" && <CabSummary it={it} />}
      {it.kind === "INSURANCE" && <InsuranceSummary it={it} />}
    </section>
  );
}

type FlightIt = Extract<Itinerary, { kind: "FLIGHT" }>;
function FlightSummary({ it }: { it: FlightIt }) {
  const onward = it.option.segments.filter((s) => !isReturnSeg(s));
  const ret = it.option.segments.filter(isReturnSeg);
  const pax = it.search.pax;
  const total = pax.adults + pax.children + pax.infants;
  const f = it.fare;
  return (
    <>
      <Journey label="Departure" segs={onward} />
      {ret.length > 0 && <Journey label="Return" segs={ret} border />}
      {[otherAirports(onward, it.search.from, it.search.to), otherAirports(ret, it.search.to, it.search.from)].filter(Boolean).map((t) => (
        <p key={t} className="border-t border-amber-100 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900 sm:px-5">{t}</p>
      ))}
      <div className="grid gap-px border-t border-ink-100 bg-ink-100 sm:grid-cols-3">
        <Info icon={<Luggage className="h-4 w-4" />} label="Baggage" value={`Cabin ${f.cabinBaggage} · Check-in ${f.checkinBaggage}`} />
        <Info icon={<Users className="h-4 w-4" />} label="Travellers" value={`${total} · ${CABIN_LABEL[f.cabin]} · ${f.fareType} fare`} />
        <Info
          icon={f.refundable ? <RefreshCw className="h-4 w-4" /> : <CircleX className="h-4 w-4" />}
          label="Fare rules"
          value={
            f.refundable
              ? `Refundable${f.cancelFee != null ? ` · cancellation ${money(f.cancelFee)}` : ""}${f.changeFee != null ? ` · change ${money(f.changeFee)}` : ""}`
              : `Non-refundable${f.changeFee != null ? ` · date change ${money(f.changeFee)}` : ""}`
          }
          tone={f.refundable ? "good" : undefined}
        />
      </div>
    </>
  );
}

/** Says so when the flight uses another airport of the same city than the one that was searched. */
function otherAirports(segs: FlightSegment[], from: string, to: string) {
  if (!segs.length) return null;
  const a = segs[0].from;
  const b = segs[segs.length - 1].to;
  const parts = [a !== from && `leaves from ${a}, not ${from}`, b !== to && `lands at ${b}, not ${to}`].filter(Boolean);
  return parts.length ? `Check the airport: this flight ${parts.join(" and ")}.` : null;
}

function Journey({ label, segs, border }: { label: string; segs: FlightSegment[]; border?: boolean }) {
  if (!segs.length) return null;
  const a = segs[0];
  const b = segs[segs.length - 1];
  const stops = segs.length - 1 + segs.reduce((x, s) => x + (s.techStops ?? 0), 0);
  const dur = segs.reduce((x, s) => x + s.durationMin + (s.layoverMin ?? 0), 0) - (b.layoverMin ?? 0);
  return (
    <div className={cn("p-4 sm:p-5", border && "border-t border-ink-100")}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-bold text-brand-700">{label}</span>
        <p className="text-sm font-bold text-ink-900">
          {a.fromCity} → {b.toCity}
        </p>
        <p className="w-full text-sm text-ink-500 sm:w-auto">
          <span className="hidden sm:inline">· </span>{fmtDate(a.depart.slice(0, 10))} · {stops ? `${stops} stop${stops > 1 ? "s" : ""}` : "Non-stop"} · {minutesToDuration(dur)}
        </p>
      </div>
      <ol className="space-y-3">
        {segs.map((s) => (
          <li key={s.id}>
            <div className="flex items-start gap-3 rounded-xl bg-ink-50 p-3">
              <AirlineLogo code={s.airline} size={36} />
              <div className="grid min-w-0 flex-1 grid-cols-[1fr_auto_1fr] items-center gap-2">
                <div>
                  <p className="text-lg font-extrabold text-ink-900 tabular">{fmtTime(s.depart)}</p>
                  <p className="truncate text-xs text-ink-500">
                    {s.from}
                    {terminalLabel(s.fromTerminal) ? ` · ${terminalLabel(s.fromTerminal)}` : ""}
                  </p>
                </div>
                <div className="flex flex-col items-center px-1 text-[11px] text-ink-500">
                  <span className="tabular">{minutesToDuration(s.durationMin)}</span>
                  <span className="relative my-1 block h-px w-14 bg-ink-300 sm:w-24">
                    <Plane className="absolute -top-[7px] left-1/2 h-3.5 w-3.5 -translate-x-1/2 rotate-45 bg-ink-50 text-ink-400" />
                  </span>
                  <span className="truncate">{s.flightNo}</span>
                </div>
                <div className="text-right">
                  <p className="text-lg font-extrabold text-ink-900 tabular">{fmtTime(s.arrive)}</p>
                  <p className="truncate text-xs text-ink-500">
                    {s.to}
                    {terminalLabel(s.toTerminal) ? ` · ${terminalLabel(s.toTerminal)}` : ""}
                  </p>
                </div>
              </div>
            </div>
            <p className="mt-1 pl-1 text-[11px] text-ink-400">
              {s.airlineName}
              {s.aircraft ? ` · ${s.aircraft}` : ""}
            </p>
            {s.layoverMin ? (
              <p className="my-2 flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-amber-300 bg-amber-50 py-1.5 text-xs font-medium text-amber-800">
                <Clock className="h-3.5 w-3.5" /> {minutesToDuration(s.layoverMin)} layover in {s.toCity}
              </p>
            ) : null}
          </li>
        ))}
      </ol>
    </div>
  );
}

type HotelIt = Extract<Itinerary, { kind: "HOTEL" }>;
function HotelSummaryCard({ it }: { it: HotelIt }) {
  const { hotel: h, room, search: q } = it;
  const guests = q.rooms.reduce((a, r) => a + r.adults + r.children, 0);
  return (
    <>
      <div className="flex gap-4 p-4 sm:p-5">
        <Picture src={h.image} variant={h.art} alt={h.name} className="h-24 w-24 shrink-0 rounded-xl sm:h-28 sm:w-36" />
        <div className="min-w-0">
          <Stars n={h.stars} />
          <h3 className="mt-0.5 text-lg font-bold leading-snug text-ink-900">{h.name}</h3>
          <p className="mt-0.5 flex items-start gap-1 text-sm text-ink-500">
            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {h.address}
          </p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-px border-t border-ink-100 bg-ink-100">
        <Info icon={<CalendarDays className="h-4 w-4" />} label="Check-in" value={`${fmtDate(q.checkIn, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}${h.checkInTime ? `, from ${h.checkInTime}` : ""}`} />
        <Info icon={<CalendarDays className="h-4 w-4" />} label="Check-out" value={`${fmtDate(q.checkOut, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}${h.checkOutTime ? `, by ${h.checkOutTime}` : ""}`} />
      </div>
      <div className="space-y-2.5 border-t border-ink-100 p-4 text-sm sm:p-5">
        <p className="flex items-center gap-2 font-semibold text-ink-900">
          <BedDouble className="h-4 w-4 text-ink-400" /> {q.rooms.length} × {room.roomName} <span className="font-normal text-ink-500">· {room.bed}</span>
        </p>
        <p className="flex items-center gap-2 text-ink-700">
          <Users className="h-4 w-4 text-ink-400" /> {guests} guest{guests > 1 ? "s" : ""} · {it.nights} night{it.nights > 1 ? "s" : ""}
        </p>
        <p className="flex items-center gap-2 text-ink-700">
          <Coffee className="h-4 w-4 text-ink-400" /> {room.meal}
        </p>
        <p className={cn("flex items-start gap-2", room.refundable ? "text-emerald-700" : "text-ink-600")}>
          {room.refundable ? <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0" /> : <CircleX className="mt-0.5 h-4 w-4 shrink-0" />} {it.cancellation}
        </p>
        {room.inclusions.length > 0 && (
          <ul className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-xs text-ink-600">
            {roomInclusions(room.inclusions).map(({ text, no }) => (
              <li key={text} className={cn("flex items-center gap-1", no && "text-ink-400")}>
                {no ? <CircleX className="h-3.5 w-3.5" aria-label="Not included" /> : <Check className="h-3.5 w-3.5 text-emerald-600" />} {text}
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

type CabIt = Extract<Itinerary, { kind: "CAB" }>;
function CabSummary({ it }: { it: CabIt }) {
  const { cab: c, search: q } = it;
  return (
    <>
      <div className="flex items-center gap-4 p-4 sm:p-5">
        <div className="grid w-28 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-brand-50 to-white p-2 sm:w-36">
          {c.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={c.image} alt={c.model} className="h-16 w-auto object-contain" />
          ) : (
            <CabArt category={c.category} />
          )}
        </div>
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wide text-accent-600">{TRIP_LABEL[q.tripType]}</p>
          <h3 className="text-lg font-bold text-ink-900">
            {c.label || CAB_LABEL[c.category]} <span className="font-medium text-ink-500">· {c.model}</span>
          </h3>
          <p className="text-sm text-ink-500">
            {[`${c.seats} seats`, `${c.bags} bags`, c.fuel, c.vendor].filter(Boolean).join(" · ")}
          </p>
        </div>
      </div>
      <div className="grid gap-px border-t border-ink-100 bg-ink-100 sm:grid-cols-2">
        <Info icon={<Route className="h-4 w-4" />} label="Route" value={`${q.from}${q.to ? ` → ${q.to}` : ""}`} />
        <Info icon={<CalendarDays className="h-4 w-4" />} label="Pickup" value={`${fmtDate(q.date)}, ${q.time}${q.hours ? ` · ${q.hours} hrs` : ""} · ${q.pax ?? 1} pax`} />
        {q.returnDate && <Info icon={<CalendarDays className="h-4 w-4" />} label="Return pickup" value={`${fmtDate(q.returnDate)}, ${q.returnTime ?? q.time}`} />}
        {it.notes?.flightNo && <Info icon={<Plane className="h-4 w-4" />} label="Flight" value={it.notes.flightNo} />}
      </div>
      <div className="grid gap-3 border-t border-ink-100 p-4 text-xs sm:grid-cols-2 sm:p-5">
        <ul className="space-y-1">
          {c.inclusions.map((x) => (
            <li key={x} className="flex items-center gap-1.5 text-ink-700">
              <Check className="h-3.5 w-3.5 text-emerald-600" /> {x}
            </li>
          ))}
        </ul>
        <ul className="space-y-1">
          {c.exclusions.map((x) => (
            <li key={x} className="flex items-center gap-1.5 text-ink-500">
              <CircleX className="h-3.5 w-3.5 text-ink-400" /> {x}
            </li>
          ))}
          {c.freeCancelHours >= 0 ? (
            <li className="flex items-center gap-1.5 font-semibold text-emerald-700">
              <BadgeCheck className="h-3.5 w-3.5" /> Free cancellation {c.freeCancelHours > 0 ? `till ${c.freeCancelHours}h before pickup` : "until pickup"}
            </li>
          ) : (
            <li className="font-semibold text-ink-500">Non-refundable</li>
          )}
        </ul>
      </div>
    </>
  );
}

type InsIt = Extract<Itinerary, { kind: "INSURANCE" }>;
function InsuranceSummary({ it }: { it: InsIt }) {
  const { plan: p, search: q } = it;
  return (
    <>
      <div className="flex items-center gap-4 p-4 sm:p-5">
        <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-brand-500 to-brand-700 text-white shadow-glow">
          <ShieldCheck className="h-7 w-7" />
        </span>
        <div className="min-w-0">
          <p className="text-xs font-semibold text-ink-500">{p.product ?? p.insurer}</p>
          <h3 className="text-lg font-bold text-ink-900">{p.name}</h3>
          <p className="text-sm text-ink-500">
            {p.sumInsuredLabel ? `In-patient care up to ${amountOnly(p.sumInsuredLabel)}` : `Sum insured ₹${p.sumInsured.toLocaleString("en-IN")}`}
            {p.product ? ` · insured by ${p.insurer}` : ""}
          </p>
        </div>
      </div>
      <div className="grid gap-px border-t border-ink-100 bg-ink-100 sm:grid-cols-2">
        <Info icon={<Plane className="h-4 w-4" />} label="Trip" value={`${q.tripType === "INTERNATIONAL" ? "International" : "Domestic"} · ${q.destination}`} />
        <Info icon={<CalendarDays className="h-4 w-4" />} label="Cover period" value={`${fmtDate(q.startDate)} – ${fmtDate(q.endDate)}`} />
      </div>
      <ul className="grid gap-2 border-t border-ink-100 p-4 text-sm sm:grid-cols-2 sm:p-5">
        {p.covers.slice(0, 8).map((c) => (
          <li key={c.label} className="flex items-center justify-between gap-3 rounded-lg bg-ink-50 px-3 py-2">
            <span className="text-ink-600">{c.label}</span>
            <span className="text-right font-semibold text-ink-900">{c.amount}</span>
          </li>
        ))}
        {p.covers.length > 8 && <li className="px-1 text-xs text-ink-500 sm:col-span-2">Plus {p.covers.length - 8} more covers{p.extras?.length ? " and 24/7 travel assistance" : ""}. Amounts are per traveller.</li>}
      </ul>
    </>
  );
}

function Info({ icon, label, value, tone }: { icon: React.ReactNode; label: string; value: string; tone?: "good" }) {
  return (
    <div className="flex items-start gap-2.5 bg-white p-3.5 sm:px-5">
      <span className="mt-0.5 text-ink-400">{icon}</span>
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-500">{label}</p>
        <p className={cn("text-sm font-medium", tone === "good" ? "text-emerald-700" : "text-ink-800")}>{value}</p>
      </div>
    </div>
  );
}

export const PRODUCT_ICON = { FLIGHT: Plane, HOTEL: BedDouble, CAB: Car, INSURANCE: ShieldCheck } as const;
