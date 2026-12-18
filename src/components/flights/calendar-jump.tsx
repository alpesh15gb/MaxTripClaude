"use client";
// "Calendar" button beside the date strip on flight results: opens the month fare calendar and
// searches the day the shopper picks (a round trip keeps the same number of days away).
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays } from "lucide-react";
import type { FlightSearch } from "@/lib/providers/types";
import { flightSearchUrl } from "@/lib/search-params";
import { addDays, parseDay, toDay } from "@/lib/format";
import { FloatingPanel } from "@/components/search/primitives";
import { FareCalendar } from "@/components/search/fare-calendar";
import { Spinner } from "@/components/ui/spinner";

export function CalendarJump({ q }: { q: FlightSearch }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const ref = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const pick = (d: string) => {
    setOpen(false);
    const gap = q.returnDate ? Math.round((parseDay(q.returnDate).getTime() - parseDay(q.date).getTime()) / 86400000) : 0;
    start(() => router.push(flightSearchUrl({ ...q, date: d, returnDate: q.returnDate ? toDay(addDays(parseDay(d), gap)) : undefined })));
  };
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="flex h-16 w-16 flex-col items-center justify-center gap-0.5 rounded-2xl border border-ink-100 bg-white text-brand-700 shadow-soft transition hover:border-brand-300 sm:w-20"
      >
        {pending ? <Spinner className="h-5 w-5" /> : <CalendarDays className="h-5 w-5" />}
        <span className="text-[11px] font-bold">Calendar</span>
      </button>
      <FloatingPanel open={open} onClose={() => setOpen(false)} anchorRef={ref} title="Fare calendar" width={640} align="right">
        <FareCalendar route={{ from: q.from, to: q.to, cabin: q.cabin }} value={q.date} min={toDay(new Date())} onPick={pick} />
      </FloatingPanel>
    </div>
  );
}
