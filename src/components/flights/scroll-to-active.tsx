"use client";
import { useEffect, useRef } from "react";

/** Horizontal list that scrolls its [aria-current] item into view on mount (date strip on phones). */
export function ScrollToActive({ className, children }: { className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const el = ref.current;
    const active = el?.querySelector<HTMLElement>("[aria-current]");
    if (el && active) el.scrollLeft = active.parentElement!.offsetLeft - (el.clientWidth - active.offsetWidth) / 2;
  }, []);
  return (
    <ul ref={ref} className={className}>
      {children}
    </ul>
  );
}
