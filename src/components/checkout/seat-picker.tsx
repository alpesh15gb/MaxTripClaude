"use client";
// Seat selection at flight checkout, laid out like the airlines' own maps: one map per flight, window to
// window with the aisle between, row numbers as the airline prints them (often no row 13), extra-legroom
// exit rows marked, seats coloured by price, taken seats crossed out. Skipping is always one tap and
// always free: the airline then gives a seat at check-in.
import { useEffect, useMemo, useState } from "react";
import { Armchair, Check, Info, Plane, X } from "lucide-react";
import type { SelectedAddon } from "@/lib/booking/types";
import type { Seat, SegmentSeatMap } from "@/lib/providers/types";
import { Spinner } from "@/components/ui/spinner";
import { cn, money } from "@/lib/format";

export interface SeatTraveller {
  index: number;
  label: string;
  name: string;
  type: "ADULT" | "CHILD" | "INFANT";
}

type Picks = Record<string, Record<number, string>>; // segmentId -> traveller index -> seat code

const tierOf = (amount: number) => (amount <= 0 ? "free" : amount <= 300 ? "low" : amount <= 800 ? "mid" : "high");
const TIER_CLASS: Record<string, string> = {
  free: "border-emerald-400 bg-emerald-50 text-emerald-800 hover:bg-emerald-100",
  low: "border-brand-200 bg-brand-50 text-brand-800 hover:bg-brand-100",
  mid: "border-brand-400 bg-brand-100 text-brand-900 hover:bg-brand-200",
  high: "border-accent-400 bg-accent-100 text-accent-900 hover:bg-accent-200",
};
const TIER_LABEL: Record<string, string> = { free: "Free", low: "Up to ₹300", mid: "₹301 to ₹800", high: "Above ₹800" };

const initials = (name: string, fallback: string) => {
  const p = name.trim().split(/\s+/).filter(Boolean);
  return p.length ? (p[0][0] + (p[1]?.[0] ?? "")).toUpperCase() : fallback;
};
const rowLabel = (s: Seat) => s.seatNo.replace(/[^0-9]/g, "") || String(s.row);
const letterOf = (s: Seat) => s.seatNo.replace(/[0-9\s]/g, "");

export function SeatPicker({
  bookingId,
  travellers,
  initial,
  onChange,
  reloadKey,
}: {
  bookingId: string;
  travellers: SeatTraveller[];
  initial: SelectedAddon[];
  onChange: (seats: SelectedAddon[]) => void;
  /** Changes after a failed submit, so the map is read again (a seat may have been taken). */
  reloadKey?: string;
}) {
  const [maps, setMaps] = useState<SegmentSeatMap[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [seg, setSeg] = useState(0);
  const [skipped, setSkipped] = useState(false);
  const seated = travellers.filter((t) => t.type !== "INFANT");
  const [active, setActive] = useState(seated[0]?.index ?? 0);
  const [picks, setPicks] = useState<Picks>(() => {
    const p: Picks = {};
    for (const a of initial) if (a.type === "seat" && a.segmentId) p[a.segmentId] = { ...p[a.segmentId], [a.traveller]: a.code };
    return p;
  });

  useEffect(() => {
    let off = false;
    fetch(`/api/bookings/${bookingId}/seats`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d: { maps?: SegmentSeatMap[]; error?: string }) => {
        if (off) return;
        const ms = d.maps ?? [];
        setMaps(ms);
        setNote(d.error ?? null);
        // Drop any pick the airline no longer shows as free.
        setPicks((p) => {
          const next: Picks = {};
          for (const m of ms) for (const [t, code] of Object.entries(p[m.segmentId] ?? {})) if (m.seats.some((s) => s.code === code && !s.booked)) next[m.segmentId] = { ...next[m.segmentId], [Number(t)]: code };
          return next;
        });
      })
      .catch(() => !off && (setMaps([]), setNote("The seat map didn't load. You'll get a free seat at check-in.")));
    return () => {
      off = true;
    };
  }, [bookingId, reloadKey]);

  const selected: SelectedAddon[] = useMemo(() => {
    if (!maps) return initial.filter((a) => a.type === "seat");
    const out: SelectedAddon[] = [];
    for (const m of maps)
      for (const [t, code] of Object.entries(picks[m.segmentId] ?? {})) {
        const s = m.seats.find((x) => x.code === code);
        if (s) out.push({ traveller: Number(t), type: "seat", code: s.code, label: `Seat ${s.seatNo} · ${m.from}–${m.to}`, amount: s.amount, segmentId: m.segmentId });
      }
    return out;
  }, [maps, picks, initial]);

  useEffect(() => onChange(selected), [selected]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!seated.length) return null;
  if (maps === null)
    return (
      <Shell sub="Loading the airline's seat map…">
        <div className="flex items-center gap-2 rounded-xl bg-ink-50 p-4 text-sm text-ink-600">
          <Spinner className="h-4 w-4" /> Getting the latest seats from the airline
        </div>
      </Shell>
    );
  if (!maps.length) return note ? <Shell sub={note} /> : null;

  const m = maps[Math.min(seg, maps.length - 1)];
  const mine = picks[m.segmentId] ?? {};
  const owner = new Map(Object.entries(mine).map(([t, c]) => [c, Number(t)]));
  const total = selected.reduce((a, x) => a + x.amount, 0);
  const activeT = seated.find((t) => t.index === active) ?? seated[0];

  const choose = (s: Seat) => {
    const who = owner.get(s.code);
    setPicks((p) => {
      const cur = { ...(p[m.segmentId] ?? {}) };
      if (who != null) delete cur[who]; // tap your own seat again to clear it
      else cur[activeT.index] = s.code;
      return { ...p, [m.segmentId]: cur };
    });
    if (who == null) {
      // Move on to the next traveller who still needs a seat on this flight.
      const next = seated.find((t) => t.index !== activeT.index && !mine[t.index]);
      if (next) setActive(next.index);
    }
  };

  if (skipped)
    return (
      <Shell sub="Optional. The airline gives you a free seat at check-in.">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-ink-50 p-4 text-sm text-ink-700">
          <span className="inline-flex items-center gap-2">
            <Check className="h-4 w-4 text-emerald-600" /> No seats picked. You&apos;ll get a free seat at check-in.
          </span>
          <button type="button" onClick={() => setSkipped(false)} className="font-semibold text-brand-700 hover:underline">
            Pick seats
          </button>
        </div>
      </Shell>
    );

  // Columns that hold no seat in any row are aisles; so is the gap between two aisle seats.
  const usedCols = new Set(m.seats.map((s) => s.col));
  const colsList = Array.from({ length: m.cols }, (_, i) => i + 1);
  const gapAfter = (c: number) => {
    const a = m.seats.find((s) => s.col === c && s.aisle);
    const b = m.seats.find((s) => s.col === c + 1 && s.aisle);
    return !!a && !!b;
  };
  const byRow = new Map<number, Map<number, Seat>>();
  for (const s of m.seats) {
    if (!byRow.has(s.row)) byRow.set(s.row, new Map());
    byRow.get(s.row)!.set(s.col, s);
  }
  const rows = [...byRow.keys()].sort((a, b) => a - b);
  const header = new Map<number, string>();
  for (const s of m.seats) if (!header.has(s.col)) header.set(s.col, letterOf(s));
  const tiers = [...new Set(m.seats.filter((s) => !s.booked).map((s) => tierOf(s.amount)))].sort((a, b) => ["free", "low", "mid", "high"].indexOf(a) - ["free", "low", "mid", "high"].indexOf(b));
  const hasLegroom = m.seats.some((s) => s.legroom);
  const freeLeft = m.seats.filter((s) => !s.booked && s.amount === 0).length;

  return (
    <Shell
      sub="Optional. Skip it and the airline gives you a free seat at check-in."
      action={
        <button type="button" onClick={() => (setPicks({}), setSkipped(true))} className="rounded-full border border-ink-200 px-3 py-1.5 text-xs font-semibold text-ink-700 transition hover:bg-ink-50">
          Skip, assign at check-in
        </button>
      }
    >
      {maps.length > 1 && (
        <div role="tablist" aria-label="Flights" className="relative mb-3 flex gap-2 overflow-x-auto scrollbar-none">
          {maps.map((x, i) => {
            const n = Object.keys(picks[x.segmentId] ?? {}).length;
            return (
              <button
                key={x.segmentId}
                type="button"
                role="tab"
                aria-selected={i === seg}
                onClick={() => setSeg(i)}
                className={cn(
                  "inline-flex shrink-0 items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold transition",
                  i === seg ? "border-brand-500 bg-brand-50 text-brand-800" : "border-ink-200 text-ink-700 hover:bg-ink-50",
                )}
              >
                <Plane className="h-3.5 w-3.5" />
                {x.from} → {x.to}
                <span className="text-xs font-medium text-ink-500">{n ? `${n}/${seated.length} seats` : x.flightNo}</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="mb-3 flex flex-wrap gap-2" aria-label="Pick a seat for">
        {seated.map((t) => {
          const code = mine[t.index];
          const s = code ? m.seats.find((x) => x.code === code) : null;
          return (
            <button
              key={t.index}
              type="button"
              onClick={() => setActive(t.index)}
              aria-pressed={t.index === activeT.index}
              className={cn(
                "inline-flex items-center gap-2 rounded-full border py-1 pl-1 pr-3 text-sm transition",
                t.index === activeT.index ? "border-brand-600 bg-brand-600 text-white shadow-soft" : "border-ink-200 bg-white text-ink-800 hover:border-brand-300",
              )}
            >
              <span className={cn("grid h-7 w-7 place-items-center rounded-full text-[11px] font-bold", t.index === activeT.index ? "bg-white/20" : "bg-ink-100 text-ink-700")}>
                {initials(t.name, String(t.index + 1))}
              </span>
              <span className="font-semibold">{t.name.trim() || t.label}</span>
              <span className={cn("text-xs", t.index === activeT.index ? "text-white/80" : "text-ink-500")}>{s ? `${s.seatNo}${s.amount ? ` · ${money(s.amount)}` : " · Free"}` : "No seat yet"}</span>
            </button>
          );
        })}
      </div>

      <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-ink-600" aria-label="Seat key">
        {tiers.map((t) => (
          <li key={t} className="inline-flex items-center gap-1.5">
            <span className={cn("h-4 w-4 rounded border-2", TIER_CLASS[t])} /> {TIER_LABEL[t]}
          </li>
        ))}
        {hasLegroom && (
          <li className="inline-flex items-center gap-1.5">
            <span className="relative h-4 w-4 rounded border-2 border-ink-300 bg-white">
              <span className="absolute inset-x-0 -bottom-1 h-1 rounded bg-amber-400" />
            </span>
            Extra legroom
          </li>
        )}
        <li className="inline-flex items-center gap-1.5">
          <span className="grid h-4 w-4 place-items-center rounded bg-ink-200 text-ink-400">
            <X className="h-3 w-3" />
          </span>
          Taken
        </li>
        <li className="inline-flex items-center gap-1.5">
          <span className="h-4 w-4 rounded bg-brand-600" /> Your pick
        </li>
      </ul>

      <div className="rounded-2xl bg-ink-50 p-3 sm:p-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-600">
          <span className="font-semibold text-ink-800">
            {m.flightNo} · {m.from} → {m.to}
            {m.aircraft ? ` · ${m.aircraft}` : ""}
          </span>
          <span>{freeLeft ? `${freeLeft} free seat${freeLeft > 1 ? "s" : ""} left` : "Picking a seat costs extra on this flight"}</span>
        </div>
        <div className="relative overflow-x-auto pb-1">
          <div className="mx-auto w-max">
            {/* Nose of the plane, so front and back read at a glance. */}
            <div className="mx-auto mb-2 flex h-10 items-end justify-center rounded-t-[999px] border-x-2 border-t-2 border-ink-200 bg-white px-10 text-[10px] font-bold uppercase tracking-[0.2em] text-ink-400">
              Front
            </div>
            <div className="rounded-b-3xl border-x-2 border-b-2 border-ink-200 bg-white px-2 pb-4 pt-2 sm:px-3">
              <div className="flex items-center gap-1 pb-1" aria-hidden>
                <span className="w-7" />
                {colsList.map((c) => (
                  <span key={c} className={cn("flex items-center", gapAfter(c) && "mr-4")}>
                    <span className={cn("w-8 text-center text-[11px] font-bold text-ink-400 sm:w-9", !usedCols.has(c) && "w-3 sm:w-3")}>{header.get(c) ?? ""}</span>
                  </span>
                ))}
                <span className="w-7" />
              </div>
              {rows.map((r) => {
                const cells = byRow.get(r)!;
                const any = [...cells.values()][0];
                const exit = [...cells.values()].some((s) => s.legroom);
                return (
                  <div key={r} className={cn("flex items-center gap-1 py-0.5", exit && "mt-2 border-t border-dashed border-amber-300 pt-2")}>
                    <span className={cn("w-7 text-right text-[10px] font-bold", exit ? "text-amber-600" : "text-transparent")}>{exit ? "EXIT" : "·"}</span>
                    {colsList.map((c) => {
                      const s = cells.get(c);
                      const gap = gapAfter(c);
                      if (!usedCols.has(c)) return <span key={c} className="w-3" />;
                      if (!s) return <span key={c} className={cn("h-8 w-8 sm:h-9 sm:w-9", gap && "mr-4")} />;
                      const who = owner.get(s.code);
                      const childBlocked = activeT.type === "CHILD" && s.legroom && who == null;
                      const t = who != null ? seated.find((x) => x.index === who) : null;
                      const window = c === Math.min(...usedCols) || c === Math.max(...usedCols);
                      const where = window ? "window" : s.aisle ? "aisle" : "middle";
                      return (
                        <span key={c} className={cn("flex items-center", gap && "mr-4")}>
                          <button
                            type="button"
                            disabled={s.booked || childBlocked}
                            onClick={() => choose(s)}
                            aria-pressed={who != null}
                            aria-label={`Seat ${s.seatNo}, ${where}${s.legroom ? ", extra legroom" : ""}, ${s.booked ? "taken" : s.amount ? money(s.amount) : "free"}${t ? `, picked for ${t.name || t.label}` : ""}`}
                            title={s.booked ? `${s.seatNo} · taken` : childBlocked ? `${s.seatNo} · exit row, adults only` : `${s.seatNo} · ${where}${s.legroom ? " · extra legroom" : ""} · ${s.amount ? money(s.amount) : "Free"}`}
                            className={cn(
                              "relative grid h-8 w-8 place-items-center rounded-t-lg rounded-b-md border-2 text-[10px] font-bold tabular transition sm:h-9 sm:w-9",
                              s.booked
                                ? "cursor-not-allowed border-transparent bg-ink-200 text-ink-400"
                                : who != null
                                  ? "border-brand-700 bg-brand-600 text-white shadow-soft"
                                  : childBlocked
                                    ? "cursor-not-allowed border-ink-200 bg-white text-ink-300"
                                    : TIER_CLASS[tierOf(s.amount)],
                            )}
                          >
                            {s.booked ? <X className="h-3.5 w-3.5" /> : who != null ? initials(t?.name ?? "", String(who + 1)) : s.amount ? "" : <span className="text-[9px]">Free</span>}
                            {s.legroom && !s.booked && <span className="absolute inset-x-1 -bottom-1 h-1 rounded bg-amber-400" />}
                          </button>
                        </span>
                      );
                    })}
                    <span className="w-7 text-left text-[10px] font-bold text-ink-400">{rowLabel(any)}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
        <p className="inline-flex items-start gap-1.5 text-xs text-ink-500">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {activeT.type === "CHILD" ? "Exit rows are for adults only, so they're greyed out for children. " : ""}
          Infants sit on an adult&apos;s lap. Prices are the airline&apos;s, per seat per flight.
        </p>
        <span className="font-semibold text-ink-800">
          {selected.length ? `${selected.length} seat${selected.length > 1 ? "s" : ""} · ${total ? money(total) : "Free"}` : "No seats picked"}
        </span>
      </div>
    </Shell>
  );
}

function Shell({ sub, action, children }: { sub: string; action?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-ink-100 bg-white p-5 shadow-soft sm:p-6" aria-label="Choose your seats">
      <div className={cn("flex items-start justify-between gap-4", !!children && "mb-4")}>
        <div className="flex items-start gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600">
            <Armchair className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-base font-bold text-ink-900">Choose your seats</h2>
            <p className="text-sm text-ink-500">{sub}</p>
          </div>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
