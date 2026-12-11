import { AIRLINE_BY_CODE } from "@/lib/providers/mock/data";
import { cn } from "@/lib/format";

/** Neutral airline badge: brand-safe coloured tile with the IATA code (real logos can be dropped in /public/airlines/{code}.png). */
export function AirlineLogo({ code, size = 40, className }: { code: string; size?: number; className?: string }) {
  const a = AIRLINE_BY_CODE[code];
  return (
    <span
      className={cn("inline-grid shrink-0 place-items-center rounded-xl font-extrabold text-white shadow-sm", className)}
      style={{ width: size, height: size, fontSize: size * 0.34, background: `linear-gradient(140deg, ${a?.color ?? "#4b5172"}, ${a?.color ?? "#4b5172"}cc)` }}
      aria-label={a?.name ?? code}
    >
      {code}
    </span>
  );
}
