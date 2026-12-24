"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { CalendarDays, Clock, Hourglass, MapPin, Navigation, Plane, Users } from "lucide-react";
import { AIRPORTS, CITIES } from "@/lib/providers/mock/data";
import type { CabSearch, CabTripType } from "@/lib/providers/types";
import { cabSearchUrl } from "@/lib/search-params";
import { addDays, cn, fmtDate, toDay } from "@/lib/format";
import { CompactShell, DateTile, SearchButton, Segmented, tileClass } from "./primitives";
import { TextSuggest, type Suggestion } from "./text-suggest";

export const CAB_TRIP_LABEL: Record<CabTripType, string> = {
  AIRPORT: "Airport transfer",
  ONEWAY: "Outstation one-way",
  ROUND: "Outstation round trip",
  HOURLY: "Local (hourly)",
};

/** Places from the supplier's address search (live) or the sandbox list, fetched as the user types. */
async function remotePlaces(q: string): Promise<Suggestion[]> {
  const res = await fetch(`/api/cabs/places?q=${encodeURIComponent(q)}`);
  if (!res.ok) return [];
  const j = (await res.json()) as { places?: { id: string; label: string }[] };
  return (j.places ?? []).map((p) => ({ value: p.label, id: p.id, title: p.label, icon: <MapPin className="h-4 w-4" /> }));
}

const pad = (n: number) => String(n).padStart(2, "0");
const hhmm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

const INDIA_AIRPORTS = AIRPORTS.filter((a) => a.country === "India");
const INDIA_CITIES = CITIES.filter((c) => c.country === "India");

function suggestPlaces(q: string, airportsFirst: boolean): Suggestion[] {
  const s = q.trim().toLowerCase();
  const airports = INDIA_AIRPORTS.filter((a) => !s || a.city.toLowerCase().includes(s) || a.code.toLowerCase() === s || a.name.toLowerCase().includes(s)).map((a) => ({
    value: `${a.city} Airport (${a.code})`,
    title: `${a.city} Airport (${a.code})`,
    subtitle: a.name,
    icon: <Plane className="h-4 w-4" />,
  }));
  const cities = INDIA_CITIES.filter((c) => !s || c.name.toLowerCase().includes(s) || c.areas.some((x) => x.toLowerCase().includes(s))).flatMap((c) => {
    const areaHits = s ? c.areas.filter((x) => x.toLowerCase().includes(s)) : [];
    const rows: Suggestion[] = [{ value: c.name, title: c.name, subtitle: `${c.state} · city centre`, icon: <MapPin className="h-4 w-4" /> }];
    for (const a of areaHits) rows.push({ value: `${a}, ${c.name}`, title: `${a}, ${c.name}`, subtitle: c.state, icon: <MapPin className="h-4 w-4" /> });
    return rows;
  });
  const out = airportsFirst ? [...airports, ...cities] : [...cities, ...airports];
  return out.slice(0, 8);
}

export function CabSearchForm({ initial, compact }: { initial?: Partial<CabSearch>; compact?: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const today = toDay(new Date());
  const [type, setType] = useState<CabTripType>(initial?.tripType ?? "AIRPORT");
  const [from, setFrom] = useState(initial?.from ?? "");
  const [fromId, setFromId] = useState(initial?.fromId);
  const [to, setTo] = useState(initial?.to ?? "");
  const [toId, setToId] = useState(initial?.toId);
  const [pax, setPax] = useState(initial?.pax ?? 1);
  const [date, setDate] = useState(initial?.date && initial.date >= today ? initial.date : toDay(addDays(new Date(), 1)));
  const [time, setTime] = useState(initial?.time ?? "09:00");
  const [hours, setHours] = useState(initial?.hours ?? 8);
  const [retDate, setRetDate] = useState(initial?.returnDate && initial.returnDate >= date ? initial.returnDate : toDay(addDays(new Date(date), 1)));
  const [retTime, setRetTime] = useState(initial?.returnTime ?? "18:00");
  const [errors, setErrors] = useState<{ from?: string; to?: string; when?: string; ret?: string }>({});

  const needsDrop = type !== "HOURLY";

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const errs: typeof errors = {};
    if (!from.trim()) errs.from = "Enter a pickup point";
    if (needsDrop && !to.trim()) errs.to = "Enter a drop point";
    if (needsDrop && from.trim() && from.trim().toLowerCase() === to.trim().toLowerCase()) errs.to = "Pickup and drop can't be the same";
    const soonest = new Date(Date.now() + 2 * 3600_000);
    if (date < toDay(soonest) || (date === toDay(soonest) && time < hhmm(soonest))) errs.when = "Book at least 2 hours before pickup";
    if (type === "ROUND" && `${retDate} ${retTime}` <= `${date} ${time}`) errs.ret = "Return must be after the pickup";
    setErrors(errs);
    if (Object.keys(errs).length) return;
    const q: CabSearch = {
      tripType: type,
      from: from.trim(),
      fromId,
      to: needsDrop ? to.trim() : undefined,
      toId: needsDrop ? toId : undefined,
      date,
      time,
      returnDate: type === "ROUND" ? retDate : undefined,
      returnTime: type === "ROUND" ? retTime : undefined,
      hours: type === "HOURLY" ? hours : undefined,
      pax,
    };
    startTransition(() => router.push(cabSearchUrl(q)));
  };

  const typeControl = (
    <Segmented
      label="Cab trip type"
      size={compact ? "sm" : "md"}
      value={type}
      onChange={(v) => {
        setType(v);
        setErrors({});
      }}
      options={[
        { value: "AIRPORT", label: "Airport transfer" },
        { value: "ONEWAY", label: "Outstation one-way" },
        { value: "ROUND", label: "Round trip" },
        { value: "HOURLY", label: "Local (hourly)" },
      ]}
    />
  );

  const round = type === "ROUND";
  const tiles = (
    <div
      className={cn(
        "grid grid-cols-2 gap-2.5",
        compact
          ? round
            ? "md:grid-cols-4 md:gap-2 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1.1fr)_minmax(0,0.9fr)_minmax(0,0.95fr)_minmax(0,0.9fr)_minmax(0,0.95fr)_minmax(0,0.7fr)_auto]"
            : "md:grid-cols-3 md:gap-2 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,0.8fr)_minmax(0,0.7fr)_auto]"
          : round
            ? "lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,0.85fr)]"
            : "lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,0.85fr)_minmax(0,0.75fr)]",
      )}
    >
      <TextSuggest
        label="Pickup"
        icon={<Navigation className="h-3.5 w-3.5" aria-hidden />}
        value={from}
        onChange={(v) => {
          setFrom(v);
          setFromId(undefined);
          setErrors((x) => ({ ...x, from: undefined }));
        }}
        onPick={(s) => setFromId(s.id)}
        remote={remotePlaces}
        placeholder={type === "AIRPORT" ? "Airport, hotel or address" : "City, area or address"}
        suggest={(q) => suggestPlaces(q, type === "AIRPORT")}
        compact={compact}
        error={errors.from}
        className={cn("col-span-2", compact ? "md:col-span-1" : "lg:col-span-1")}
      />
      {needsDrop ? (
        <TextSuggest
          label={type === "ROUND" ? "Destination" : "Drop"}
          icon={<MapPin className="h-3.5 w-3.5" aria-hidden />}
          value={to}
          onChange={(v) => {
            setTo(v);
            setToId(undefined);
            setErrors((x) => ({ ...x, to: undefined }));
          }}
          onPick={(s) => setToId(s.id)}
          remote={remotePlaces}
          placeholder={type === "AIRPORT" ? "Hotel, address or airport" : "Where to?"}
          suggest={(q) => suggestPlaces(q, type === "AIRPORT")}
          compact={compact}
          error={errors.to}
          className={cn("col-span-2", compact ? "md:col-span-1" : "lg:col-span-1")}
        />
      ) : (
        <label className={cn(tileClass(compact, "cursor-pointer"), "col-span-2", compact ? "md:col-span-1" : "lg:col-span-1")}>
          <span className={cn("flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-ink-500", compact && "md:text-[10px]")}>
            <Hourglass className="h-3.5 w-3.5" aria-hidden />
            Package
          </span>
          <select
            value={hours}
            onChange={(e) => setHours(Number(e.target.value))}
            className={cn("mt-0.5 w-full cursor-pointer appearance-none bg-transparent text-lg font-extrabold text-ink-900 focus:outline-none", compact && "md:text-sm md:font-bold")}
          >
            {[4, 6, 8, 10, 12].map((h) => (
              <option key={h} value={h}>
                {h} hrs · {h * 10} km
              </option>
            ))}
          </select>
        </label>
      )}
      <DateTile
        label="Pickup date"
        icon={<CalendarDays className="h-3.5 w-3.5" aria-hidden />}
        value={date}
        min={today}
        onChange={(d) => {
          setDate(d);
          if (retDate < d) setRetDate(toDay(addDays(new Date(d), 1)));
          setErrors((x) => ({ ...x, when: undefined }));
        }}
        compact={compact}
        error={errors.when}
      />
      <TimeTile
        label="Time"
        value={time}
        onChange={(v) => {
          setTime(v);
          setErrors((x) => ({ ...x, when: undefined }));
        }}
        compact={compact}
        aria="Pickup time"
      />
      {round && (
        <>
          <DateTile
            label="Return date"
            icon={<CalendarDays className="h-3.5 w-3.5" aria-hidden />}
            value={retDate}
            min={date}
            onChange={(d) => {
              setRetDate(d);
              setErrors((x) => ({ ...x, ret: undefined }));
            }}
            compact={compact}
            error={errors.ret}
          />
          <TimeTile
            label="Return time"
            value={retTime}
            onChange={(v) => {
              setRetTime(v);
              setErrors((x) => ({ ...x, ret: undefined }));
            }}
            compact={compact}
            aria="Return pickup time"
          />
        </>
      )}
      <label className={tileClass(compact, "cursor-pointer")}>
        <span className={cn("flex min-w-0 items-center gap-1.5 whitespace-nowrap text-[11px] font-bold uppercase tracking-wider text-ink-500", compact && "md:text-[10px] md:tracking-wide")}>
          <Users className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className={cn("truncate", compact && "lg:hidden")}>Passengers</span>
          {compact && <span className="hidden lg:inline">Pax</span>}
        </span>
        <select
          value={pax}
          onChange={(e) => setPax(Number(e.target.value))}
          aria-label="Passengers"
          className={cn("mt-0.5 w-full cursor-pointer appearance-none bg-transparent text-lg font-extrabold text-ink-900 focus:outline-none", compact && "md:text-sm md:font-bold")}
        >
          {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
      {compact && <SearchButton pending={pending} compact className="col-span-2 md:col-span-1">Update</SearchButton>}
    </div>
  );

  if (compact) {
    return (
      <CompactShell
        summary={
          <>
            <span className="block truncate text-sm font-extrabold text-ink-900">
              {from || "Pickup"}
              {needsDrop && to ? ` → ${to}` : ""}
            </span>
            <span className="block truncate text-xs text-ink-500">
              {CAB_TRIP_LABEL[type]} · {fmtDate(date, { day: "numeric", month: "short" })}, {time}
              {round ? ` – ${fmtDate(retDate, { day: "numeric", month: "short" })}` : ""}
              {type === "HOURLY" ? ` · ${hours} hrs` : ""} · {pax} pax
            </span>
          </>
        }
      >
        <form onSubmit={submit} className="rounded-2xl border border-ink-100 bg-white p-2 shadow-soft">
          <div className="mb-2 px-1 pt-1">{typeControl}</div>
          {tiles}
        </form>
      </CompactShell>
    );
  }

  return (
    <form onSubmit={submit}>
      <div className="mb-4">{typeControl}</div>
      {tiles}
      <div className="mt-4 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs font-medium text-ink-500">What each fare includes is listed on the cab · Book at least 2 hours before pickup</p>
        <SearchButton pending={pending} className="w-full sm:w-auto sm:min-w-48">
          Search cabs
        </SearchButton>
      </div>
    </form>
  );
}

function TimeTile({ label, value, onChange, compact, aria }: { label: string; value: string; onChange: (v: string) => void; compact?: boolean; aria: string }) {
  return (
    <label className={tileClass(compact, "cursor-pointer")}>
      <span className={cn("flex items-center gap-1.5 whitespace-nowrap text-[11px] font-bold uppercase tracking-wider text-ink-500", compact && "md:text-[10px]")}>
        <Clock className="h-3.5 w-3.5" aria-hidden />
        {label}
      </span>
      <input
        type="time"
        value={value}
        step={900}
        onChange={(e) => e.target.value && onChange(e.target.value)}
        aria-label={aria}
        className={cn("mt-0.5 w-full min-w-0 cursor-pointer bg-transparent text-lg font-extrabold text-ink-900 focus:outline-none [color-scheme:light]", compact && "md:text-sm md:font-bold")}
      />
    </label>
  );
}
