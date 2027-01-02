"use client";
import { createPortal } from "react-dom";
import { useEffect } from "react";
import { Clock3, Plane, X } from "lucide-react";
import { AirlineLogo } from "@/components/ui";
import { CABIN_LABEL, type Cabin } from "@/lib/providers/types";
import { useAirports } from "@/components/search/use-airports";
import { cn, fmtDate, fmtTime, minutesToDuration, terminalLabel } from "@/lib/format";
import { FareFacts } from "./flight-card";
import { stopsLabel, type VFlight, type VLeg, laterWays } from "./model";

export function Sheet({ open, onClose, title, children, side = "right", footer }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; side?: "right" | "left"; footer?: React.ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[80]" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label="Close" className="absolute inset-0 bg-ink-950/50 backdrop-blur-[2px]" onClick={onClose} />
      <div
        className={cn(
          "absolute inset-x-0 bottom-0 flex max-h-[90dvh] animate-fade-up flex-col rounded-t-3xl bg-white shadow-lift",
          "sm:inset-y-0 sm:bottom-auto sm:h-dvh sm:max-h-none sm:w-[30rem] sm:rounded-none",
          side === "right" ? "sm:left-auto sm:right-0" : "sm:left-0 sm:right-auto",
        )}
      >
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-ink-100 px-5">
          <p className="text-base font-bold text-ink-900">{title}</p>
          <button type="button" onClick={onClose} className="grid h-11 w-11 place-items-center rounded-full text-ink-500 hover:bg-ink-100" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
        {footer && <div className="shrink-0 border-t border-ink-100 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export function FlightDetails({ f, cabin, onClose }: { f: VFlight | null; cabin: Cabin; onClose: () => void }) {
  return (
    <Sheet open={!!f} onClose={onClose} title="Flight details">
      {f && (
        <div className="p-5">
          <LegDetails f={f} cabin={cabin} />
          {laterWays(f).map((w, i) => (
            <div key={i} className="mt-6 border-t border-ink-100 pt-6">
              <LegDetails f={w} cabin={cabin} />
            </div>
          ))}

          <h3 className="mt-6 text-sm font-bold text-ink-900">{f.back ? "Fares for both ways" : f.more ? "Fares for the whole trip" : "Fares on this flight"}</h3>
          <ul className="mt-3 space-y-3">
            {f.fares.map((fare) => (
              <li key={fare.id} className="rounded-2xl border border-ink-100 p-4">
                <p className="mb-2 text-sm font-bold text-ink-900">{fare.fareType}</p>
                <FareFacts fare={fare} />
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-ink-500">Times are local to each airport. Fare rules are set by the airline and confirmed again before payment.</p>
        </div>
      )}
    </Sheet>
  );
}

function LegDetails({ f, cabin }: { f: VLeg; cabin: Cabin }) {
  return (
    <>
      <div className="flex items-center justify-between">
        <div>
          <p className="text-lg font-extrabold text-ink-900">
            {f.segments[0].fromCity} → {f.segments[f.segments.length - 1].toCity}
          </p>
          <p className="text-sm text-ink-500">
            {fmtDate(f.depart.slice(0, 10))} · {minutesToDuration(f.durationMin)} · {stopsLabel(f.stops)}
          </p>
        </div>
      </div>

      <ol className="mt-5">
        {f.segments.map((s, i) => (
          <li key={s.id}>
            <div className="rounded-2xl border border-ink-100 p-4">
              <div className="flex items-center gap-3">
                <AirlineLogo code={s.airline} size={36} />
                <div className="min-w-0">
                  <p className="text-sm font-bold text-ink-900">
                    {s.airlineName} · {s.flightNo}
                  </p>
                  <p className="text-xs text-ink-500">
                    {CABIN_LABEL[cabin]}
                    {s.aircraft ? ` · ${s.aircraft}` : ""}
                  </p>
                </div>
              </div>
              <div className="mt-4 grid grid-cols-[auto_1fr] gap-x-4">
                <div className="flex flex-col items-center pt-1">
                  <span className="h-2.5 w-2.5 rounded-full border-2 border-brand-600 bg-white" />
                  <span className="my-1 w-px flex-1 border-l border-dashed border-ink-300" />
                  <span className="h-2.5 w-2.5 rounded-full bg-brand-600" />
                </div>
                <div className="space-y-4">
                  <Stop time={s.depart} code={s.from} city={s.fromCity} terminal={s.fromTerminal} />
                  <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-500">
                    <Plane className="h-3.5 w-3.5 rotate-90" aria-hidden />
                    {minutesToDuration(s.durationMin)} flight
                    {s.techStops ? ` · lands ${s.techStops === 1 ? "once" : `${s.techStops} times`} on the way` : ""}
                  </p>
                  <Stop time={s.arrive} code={s.to} city={s.toCity} terminal={s.toTerminal} />
                </div>
              </div>
            </div>
            {i < f.segments.length - 1 && (
              <div className="my-3 flex items-center gap-2 rounded-xl bg-accent-50 px-4 py-2.5 text-xs font-semibold text-accent-700">
                <Clock3 className="h-4 w-4" aria-hidden />
                {minutesToDuration(s.layoverMin ?? 0)} layover in {s.toCity} ({s.to})
                {(s.layoverMin ?? 0) > 240 ? " · long wait" : (s.layoverMin ?? 0) < 75 ? " · short connection" : ""}
              </div>
            )}
          </li>
        ))}
      </ol>
    </>
  );
}

function Stop({ time, code, city, terminal }: { time: string; code: string; city: string; terminal?: string }) {
  const a = useAirports([code]).find(code);
  return (
    <div>
      <p className="text-sm font-extrabold text-ink-900">
        {fmtTime(time)} <span className="font-semibold text-ink-500">· {fmtDate(time.slice(0, 10), { day: "numeric", month: "short" })}</span>
      </p>
      <p className="text-sm font-semibold text-ink-800">
        {a?.city ?? city} ({code})
      </p>
      <p className="text-xs text-ink-500">
        {a?.name ?? ""}
        {terminalLabel(terminal) ? ` · ${terminalLabel(terminal)}` : ""}
      </p>
    </div>
  );
}
