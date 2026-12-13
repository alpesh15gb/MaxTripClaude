"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";

/**
 * Result count plus how old the prices are. Results may come from a short-lived cache, so once they are
 * a few minutes old (or the tab sat open) the shopper gets a one-tap refresh. Prices are re-checked with
 * the airline or hotel before payment either way.
 */
export function PriceFreshness({ at, count, noun = "flight", refreshHref, feeNote }: { at: number; count?: number; noun?: string; refreshHref: string; feeNote?: string }) {
  const [now, setNow] = useState(at);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const mins = Math.max(0, Math.floor((now - at) / 60_000));
  const old = mins >= 10;
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-500">
      {count != null && (
        <>
          <span className="font-semibold text-ink-700">
            {count} {noun}
            {count === 1 ? "" : "s"} found
          </span>
          <span aria-hidden className="text-ink-300">·</span>
        </>
      )}
      <span>{mins < 1 ? "Prices updated just now" : `Prices updated ${mins} min ago`}</span>
      {feeNote && (
        <>
          <span aria-hidden className="text-ink-300">·</span>
          <span>{feeNote}</span>
        </>
      )}
      {mins >= 2 && (
        <Link
          href={refreshHref}
          className={
            old
              ? "inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-800 ring-1 ring-amber-200 hover:bg-amber-100"
              : "inline-flex items-center gap-1 text-xs font-bold text-brand-700 hover:underline"
          }
        >
          <RefreshCw className="h-3 w-3" aria-hidden />
          {old ? "Refresh prices" : "Refresh"}
        </Link>
      )}
    </div>
  );
}
