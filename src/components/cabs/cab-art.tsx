// Illustrative side-view vehicles per cab category (vector, no images needed).
import type { CabOption } from "@/lib/providers/types";

type Cat = CabOption["category"];

const SHAPES: Record<Cat, { body: string; windows: string[]; wheels: [number, number]; r: number; c1: string; c2: string }> = {
  HATCHBACK: {
    body: "M28 64 V50 Q28 42 38 40 L62 38 L80 22 Q84 19 92 19 H130 Q138 19 142 26 L152 40 Q170 42 172 52 V64 Z",
    windows: ["M68 38 L84 25 H106 V38 Z", "M110 25 H128 Q133 25 136 30 L141 38 H110 Z"],
    wheels: [58, 146],
    r: 12,
    c1: "#8b70ff",
    c2: "#5c31ee",
  },
  SEDAN: {
    body: "M14 64 V52 Q14 45 24 44 L56 40 L76 24 Q80 21 88 21 H124 Q132 21 138 27 L152 40 L176 42 Q186 43 186 52 V64 Z",
    windows: ["M64 40 L80 27 H104 V40 Z", "M108 27 H122 Q128 27 132 31 L141 40 H108 Z"],
    wheels: [50, 156],
    r: 12,
    c1: "#6e4bfa",
    c2: "#3f1fa8",
  },
  SUV: {
    body: "M14 64 V46 Q14 38 24 37 L48 35 L62 17 Q65 14 72 14 H150 Q158 14 162 20 L172 35 Q186 37 186 46 V64 Z",
    windows: ["M54 35 L66 19 H100 V35 Z", "M104 19 H130 V35 H104 Z", "M134 19 H150 Q155 19 158 24 L164 35 H134 Z"],
    wheels: [50, 152],
    r: 14,
    c1: "#ff7b3e",
    c2: "#ee400c",
  },
  PREMIUM: {
    body: "M12 64 V54 Q12 47 22 46 L60 41 L82 25 Q87 22 96 22 H126 Q135 22 141 28 L156 41 L180 43 Q188 44 188 53 V64 Z",
    windows: ["M70 41 L86 28 H108 V41 Z", "M112 28 H124 Q131 28 135 32 L144 41 H112 Z"],
    wheels: [50, 158],
    r: 12,
    c1: "#383d5c",
    c2: "#13172f",
  },
  TEMPO: {
    body: "M10 64 V22 Q10 12 20 12 H150 Q160 12 166 20 L182 40 Q190 42 190 52 V64 Z",
    windows: ["M20 20 H44 V36 H20 Z", "M50 20 H74 V36 H50 Z", "M80 20 H104 V36 H80 Z", "M110 20 H134 V36 H110 Z", "M140 20 H152 Q157 20 160 24 L170 36 H140 Z"],
    wheels: [44, 158],
    r: 13,
    c1: "#14b8a6",
    c2: "#0f766e",
  },
};

export function CabArt({ category, className }: { category: Cat; className?: string }) {
  const s = SHAPES[category] ?? SHAPES.SEDAN;
  const id = `cab-${category}`;
  return (
    <svg viewBox="0 0 200 86" className={className ?? "h-auto w-full"} role="img" aria-label={`${category.toLowerCase()} illustration`}>
      <defs>
        <linearGradient id={`${id}-b`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={s.c1} />
          <stop offset="1" stopColor={s.c2} />
        </linearGradient>
        <linearGradient id={`${id}-w`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#eef2ff" />
          <stop offset="1" stopColor="#c7d2fe" />
        </linearGradient>
      </defs>
      <ellipse cx="100" cy="78" rx="88" ry="5" fill="#13172f" opacity="0.12" />
      <path d={s.body} fill={`url(#${id}-b)`} />
      <path d={s.body} fill="none" stroke="#fff" strokeOpacity="0.18" strokeWidth="1.5" />
      {s.windows.map((w, i) => (
        <path key={i} d={w} fill={`url(#${id}-w)`} opacity="0.95" />
      ))}
      <rect x="20" y="52" width="160" height="2" rx="1" fill="#fff" opacity="0.25" />
      <rect x={s.wheels[1] + s.r + 4} y="47" width="9" height="4" rx="2" fill="#fff4cc" />
      <rect x="12" y="49" width="6" height="4" rx="2" fill="#ff6b6b" opacity="0.9" />
      {s.wheels.map((x) => (
        <g key={x}>
          <circle cx={x} cy="66" r={s.r} fill="#13172f" />
          <circle cx={x} cy="66" r={s.r * 0.52} fill="#d9dcea" />
          <circle cx={x} cy="66" r={s.r * 0.18} fill="#636a8a" />
        </g>
      ))}
    </svg>
  );
}

export const CAB_LABEL: Record<Cat, string> = { HATCHBACK: "Hatchback", SEDAN: "Sedan", SUV: "SUV", PREMIUM: "Premium", TEMPO: "Tempo Traveller" };
export const CAB_TINT: Record<Cat, string> = {
  HATCHBACK: "from-brand-50 to-white",
  SEDAN: "from-brand-100/60 to-white",
  SUV: "from-accent-50 to-white",
  PREMIUM: "from-ink-100 to-white",
  TEMPO: "from-teal-50 to-white",
};
export const TRIP_LABEL: Record<string, string> = { AIRPORT: "Airport transfer", ONEWAY: "Outstation one-way", ROUND: "Outstation round trip", HOURLY: "Local (hourly)" };
