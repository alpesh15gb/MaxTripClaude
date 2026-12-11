import { Check } from "lucide-react";
import { cn } from "@/lib/format";

const STEPS = ["Review", "Travellers", "Pay"];

/** 3-step progress header. `current` is the 0-based active step. */
export function CheckoutSteps({ current }: { current: number }) {
  return (
    <ol className="flex items-center gap-2 sm:gap-3" aria-label="Checkout progress">
      {STEPS.map((s, i) => {
        const done = i < current;
        const active = i === current;
        return (
          <li key={s} className="flex items-center gap-2 sm:gap-3" aria-current={active ? "step" : undefined}>
            <span
              className={cn(
                "grid h-7 w-7 place-items-center rounded-full text-xs font-bold transition",
                done ? "bg-emerald-500 text-white" : active ? "bg-white text-brand-700 ring-4 ring-white/25" : "bg-white/15 text-white/70",
              )}
            >
              {done ? <Check className="h-4 w-4" strokeWidth={3} /> : i + 1}
            </span>
            <span className={cn("text-sm font-semibold", active ? "text-white" : done ? "text-white/90" : "text-white/60")}>{s}</span>
            {i < STEPS.length - 1 && <span className={cn("h-px w-6 sm:w-14", done ? "bg-emerald-400" : "bg-white/25")} />}
          </li>
        );
      })}
    </ol>
  );
}
