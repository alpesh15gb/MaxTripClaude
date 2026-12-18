"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";

/**
 * Result count plus how old the prices are. Results may come from the search cache, so once they are a
 * few minutes old (or the tab sat open) the shopper gets a one-tap refresh. When the page was served
 * from an older copy while a new search runs (`watch`), it checks every 2 seconds for up to 30 seconds
 * and swaps in the new prices by itself. Prices are re-checked with the airline or hotel before payment
 * either way.
 */
export function PriceFreshness({
  at,
  count,
  noun = "flight",
  refreshHref,
  feeNote,
  watch,
}: {
  at: number;
  count?: number;
  noun?: string;
  refreshHref: string;
  feeNote?: string;
  /** e.g. { kind: "flight", q: "from=DEL&to=BOM&..." }: set when these prices came from an older copy. */
  watch?: { kind: "flight" | "hotel"; q: string };
}) {
  const router = useRouter();
  const [now, setNow] = useState(at);
  const [checking, setChecking] = useState(!!watch);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!watch) return setChecking(false);
    setChecking(true);
    let stop = false;
    let tries = 0;
    const url = `/api/search/fresh?kind=${watch.kind}&after=${at}&q=${encodeURIComponent(watch.q)}`;
    const tick = async () => {
      if (stop) return;
      tries++;
      try {
        const r = await fetch(url, { cache: "no-store" }).then((x) => x.json());
        if (stop) return;
        if (r.newer) {
          router.refresh();
          return;
        }
        if (!r.running && tries > 2) return setChecking(false);
      } catch {
        /* try again */
      }
      if (tries < 15) setTimeout(tick, 2000);
      else setChecking(false);
    };
    const t = setTimeout(tick, 1500);
    return () => {
      stop = true;
      clearTimeout(t);
    };
  }, [watch?.kind, watch?.q, at, router]); // eslint-disable-line react-hooks/exhaustive-deps

  const mins = Math.max(0, Math.floor((now - at) / 60_000));
  const old = mins >= 10 && !checking;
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
      <span>{mins < 1 ? "Prices updated just now" : `Prices updated ${mins < 120 ? `${mins} min` : `${Math.floor(mins / 60)} hours`} ago`}</span>
      {checking && (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700" role="status">
          <RefreshCw className="h-3 w-3 animate-spin" aria-hidden />
          Checking for newer prices
        </span>
      )}
      {feeNote && (
        <>
          <span aria-hidden className="text-ink-300">·</span>
          <span>{feeNote}</span>
        </>
      )}
      {!checking && mins >= 2 && (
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
