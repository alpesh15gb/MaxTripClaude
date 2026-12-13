import { cn } from "@/lib/format";

/**
 * Shown while a live supplier search runs: a bar that keeps moving (fast at first, then easing towards
 * the end) and short status lines, the way the big travel sites do, instead of a still skeleton that looks
 * frozen after a couple of seconds. Pure CSS, so it animates from the first byte, before any JavaScript.
 */
export function SearchProgress({ steps, expectMs = 7000, className, children }: { steps: string[]; expectMs?: number; className?: string; children?: React.ReactNode }) {
  const per = Math.round(expectMs / steps.length);
  return (
    <div className={cn("animate-fade-up", className)} role="status" aria-live="polite" aria-label={steps[0]}>
      <div className="rounded-2xl border border-ink-100 bg-white p-4 shadow-soft sm:p-5">
        <div className="relative h-5 overflow-hidden">
          {steps.map((s, i) => {
            const last = i === steps.length - 1;
            return (
              <p
                key={s}
                aria-hidden={i > 0}
                className={cn("absolute inset-0 truncate text-sm font-bold text-ink-900", last ? "search-step-last" : "search-step")}
                style={{ "--step-ms": `${per}ms`, "--step-delay": `${i * per}ms` } as React.CSSProperties}
              >
                {s}
              </p>
            );
          })}
        </div>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-ink-100">
          <div
            className="search-bar h-full rounded-full bg-gradient-to-r from-brand-500 via-brand-600 to-accent-500"
            style={{ "--search-ms": `${expectMs}ms` } as React.CSSProperties}
          />
        </div>
        {children}
      </div>
    </div>
  );
}
