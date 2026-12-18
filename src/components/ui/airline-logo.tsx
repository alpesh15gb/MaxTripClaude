"use client";
import { useEffect, useRef, useState } from "react";
import { AIRLINE_BY_CODE } from "@/lib/providers/mock/data";
import { cn } from "@/lib/format";

/**
 * Airline logo by IATA code, served and cached by our own /airline-logo route.
 * Falls back to a coloured tile with the code when there's no logo for that airline.
 */
export function AirlineLogo({ code, size = 40, className }: { code: string; size?: number; className?: string }) {
  const a = AIRLINE_BY_CODE[code];
  const valid = /^[A-Z0-9]{2}$/i.test(code ?? "");
  const [failed, setFailed] = useState(!valid);
  const img = useRef<HTMLImageElement>(null);

  // An image that failed before the page became interactive never fires onError.
  useEffect(() => {
    const el = img.current;
    if (el && el.complete && el.naturalWidth === 0) setFailed(true);
  }, []);

  if (failed) {
    return (
      <span
        className={cn("inline-grid shrink-0 place-items-center rounded-xl font-extrabold text-white shadow-sm", className)}
        style={{ width: size, height: size, fontSize: size * 0.34, background: `linear-gradient(140deg, ${a?.color ?? "#4b5172"}, ${a?.color ?? "#4b5172"}cc)` }}
        role="img"
        aria-label={a?.name ?? code}
      >
        {code}
      </span>
    );
  }
  return (
    <span className={cn("inline-grid shrink-0 place-items-center overflow-hidden rounded-xl border border-ink-100 bg-white", className)} style={{ width: size, height: size }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={img}
        src={`/airline-logo/${code.toUpperCase()}`}
        alt={a?.name ?? code}
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
        className="h-[86%] w-[86%] object-contain"
      />
    </span>
  );
}
