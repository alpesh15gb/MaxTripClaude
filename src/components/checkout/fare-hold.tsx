"use client";
import { useEffect, useState } from "react";
import { Timer } from "lucide-react";
import { cn } from "@/lib/format";

/** How long the airline holds this fare. When it runs out we re-check the fare at payment, so nothing breaks. */
export function FareHold({ until }: { until: string }) {
  const end = Date.parse(until);
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  if (now == null || !Number.isFinite(end)) return null;
  const left = Math.max(0, Math.floor((end - now) / 1000));
  const mm = String(Math.floor(left / 60)).padStart(2, "0");
  const ss = String(left % 60).padStart(2, "0");
  const low = left < 180;
  return (
    <div
      role="timer"
      aria-live={low ? "polite" : "off"}
      className={cn(
        "mb-5 flex items-center gap-3 rounded-2xl border p-3.5 text-sm",
        left === 0 ? "border-ink-200 bg-white text-ink-700" : low ? "border-amber-200 bg-amber-50 text-amber-900" : "border-brand-100 bg-brand-50 text-brand-900",
      )}
    >
      <Timer className={cn("h-5 w-5 shrink-0", low ? "text-amber-600" : "text-brand-600")} aria-hidden />
      {left > 0 ? (
        <p>
          Fare held for <span className="font-extrabold tabular">{mm}:{ss}</span>. Finish your details and pay before then to keep this price.
        </p>
      ) : (
        <p>The airline&apos;s hold on this fare has ended. We&apos;ll check the latest fare when you continue to payment.</p>
      )}
    </div>
  );
}
