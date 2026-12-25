// Small animated scenes that sit under the search progress bar while TripJack answers.
// SVG with SMIL and CSS only: no library, nothing to download, and it starts moving with the
// first byte of HTML, before any JavaScript. People who ask for reduced motion see a still scene.
import { AirlineLogo } from "@/components/ui/airline-logo";
import { AIRPORT_BY_CODE } from "@/lib/providers/mock/data";
import { Maxi } from "@/components/maxi";
import { cn } from "@/lib/format";

const FLY_S = 3.4; // one flight across the arc
const ARC = "M 24 66 Q 200 -14 376 66";
const AIRLINES = ["6E", "AI", "QP", "IX", "SG"];

/** A plane flying a dotted arc from origin to destination, with the airlines being checked below. */
export function FlightJourney({ from, to, fromCity, toCity, roundTrip, className }: { from?: string; to?: string; fromCity?: string; toCity?: string; roundTrip?: boolean; className?: string }) {
  // The loading screen has only the codes, and the browser knows only some cities. The page sends the names.
  const a = fromCity ?? (from ? AIRPORT_BY_CODE[from]?.city : undefined);
  const b = toCity ?? (to ? AIRPORT_BY_CODE[to]?.city : undefined);
  return (
    <div className={cn("mt-5 select-none", className)} aria-hidden>
      <div className="mx-auto grid max-w-3xl grid-cols-2 items-end gap-x-2 gap-y-1 sm:flex sm:gap-4">
        <Endpoint code={from} city={a} />
        <div className="relative order-last col-span-2 min-w-0 sm:order-none sm:flex-1">
          <Clouds />
          <svg viewBox="0 0 400 76" className="relative block h-auto w-full overflow-visible" fill="none">
            <defs>
              <linearGradient id="mt-trail" x1="0" x2="1" y1="0" y2="0">
                <stop offset="0" stopColor="var(--color-brand-500)" stopOpacity="0.15" />
                <stop offset="0.7" stopColor="var(--color-brand-500)" />
                <stop offset="1" stopColor="var(--color-accent-500)" />
              </linearGradient>
            </defs>
            <path d={ARC} stroke="var(--color-ink-200)" strokeWidth="2" strokeDasharray="1 7" strokeLinecap="round" />
            {/* The trail draws itself behind the plane */}
            <path d={ARC} pathLength={1} stroke="url(#mt-trail)" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="1 1" strokeDashoffset="1" className="scene-moving">
              <animate attributeName="stroke-dashoffset" values="1;0;0" keyTimes="0;0.92;1" dur={`${FLY_S}s`} repeatCount="indefinite" calcMode="spline" keySplines="0.45 0 0.55 1;0 0 1 1" />
              <animate attributeName="opacity" values="1;1;0" keyTimes="0;0.85;1" dur={`${FLY_S}s`} repeatCount="indefinite" />
            </path>
            <Pin x={24} y={66} />
            <Pin x={376} y={66} delay={FLY_S * 0.8} />
            <g className="scene-moving">
              <g opacity="0">
                <animateMotion dur={`${FLY_S}s`} repeatCount="indefinite" rotate="auto" path={ARC} keyPoints="0;1;1" keyTimes="0;0.92;1" calcMode="spline" keySplines="0.45 0 0.55 1;0 0 1 1" />
                <animate attributeName="opacity" values="0;1;1;0;0" keyTimes="0;0.08;0.86;0.94;1" dur={`${FLY_S}s`} repeatCount="indefinite" />
                <Plane />
              </g>
            </g>
            {/* Still plane for reduced motion */}
            <g className="scene-still" transform="translate(200 26)">
              <Plane />
            </g>
          </svg>
        </div>
        <Endpoint code={to} city={b} right />
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-ink-100 pt-4">
        <span className="text-xs font-semibold text-ink-500">{roundTrip ? "Checking both ways on" : "Checking fares on"}</span>
        <ul className="flex items-center gap-2">
          {AIRLINES.map((c, i) => (
            <li key={c} className="scene-airline relative" style={{ "--d": `${0.5 + i * 0.9}s` } as React.CSSProperties}>
              <AirlineLogo code={c} size={28} className="rounded-lg" />
              <span className="scene-tick absolute -bottom-1 -right-1 grid h-3.5 w-3.5 place-items-center rounded-full bg-emerald-500 text-white ring-2 ring-white">
                <svg viewBox="0 0 12 12" className="h-2 w-2" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M2.5 6.2 5 8.5l4.5-5" />
                </svg>
              </span>
            </li>
          ))}
          <li className="text-xs font-semibold text-ink-400">and more</li>
        </ul>
      </div>
    </div>
  );
}

/** Windows lighting up across a small skyline while hotels are checked, with a pin dropping on it. */
export function HotelScan({ city, className }: { city?: string; className?: string }) {
  const towers = [
    { x: 20, w: 46, h: 46 },
    { x: 74, w: 38, h: 64 },
    { x: 120, w: 56, h: 80 },
    { x: 184, w: 40, h: 56 },
    { x: 232, w: 50, h: 70 },
    { x: 290, w: 36, h: 42 },
    { x: 334, w: 46, h: 58 },
  ];
  let n = 0;
  return (
    <div className={cn("mt-5 select-none", className)} aria-hidden>
      <div className="mx-auto flex max-w-2xl items-end gap-3 sm:gap-5">
      <Maxi pose="searching" eager float className="h-16 shrink-0 sm:h-24" />
      <svg viewBox="0 0 400 100" className="block h-auto min-w-0 flex-1" fill="none">
        <line x1="8" x2="392" y1="96" y2="96" stroke="var(--color-ink-200)" strokeWidth="2" strokeLinecap="round" />
        {towers.map((t, ti) => (
          <g key={ti}>
            <rect x={t.x} y={96 - t.h} width={t.w} height={t.h} rx="4" fill="var(--color-ink-100)" />
            {Array.from({ length: Math.floor((t.h - 12) / 12) }, (_, r) =>
              Array.from({ length: Math.floor((t.w - 8) / 12) }, (_, c) => {
                const k = n++;
                return (
                  <rect
                    key={`${r}-${c}`}
                    x={t.x + 7 + c * 12}
                    y={96 - t.h + 8 + r * 12}
                    width="6"
                    height="6"
                    rx="1.5"
                    className="scene-window"
                    style={{ "--d": `${((k * 7) % 23) * 0.13}s` } as React.CSSProperties}
                  />
                );
              }),
            )}
          </g>
        ))}
        <g className="scene-pin" transform="translate(148 4)">
          <path d="M0 0c-7.2 0-13 5.6-13 12.6C-13 22 0 34 0 34s13-12 13-21.4C13 5.6 7.2 0 0 0Z" fill="var(--color-accent-500)" />
          <circle cx="0" cy="12.5" r="4.6" fill="white" />
        </g>
      </svg>
      </div>
      {city && <p className="mt-2 text-center text-xs font-semibold text-ink-500">Checking hotels across {city}</p>}
    </div>
  );
}

function Endpoint({ code, city, right }: { code?: string; city?: string; right?: boolean }) {
  return (
    <div className={cn("shrink-0 pb-0.5 sm:w-24", right && "justify-self-end text-right")}>
      <p className="text-2xl font-extrabold leading-none tracking-tight text-ink-900 sm:text-3xl">{code ?? "···"}</p>
      <p className="mt-1 truncate text-xs text-ink-500">{city ?? (right ? "To" : "From")}</p>
    </div>
  );
}

function Pin({ x, y, delay = 0 }: { x: number; y: number; delay?: number }) {
  return (
    <g>
      <circle cx={x} cy={y} r="5" fill="var(--color-brand-500)" opacity="0.25" className="scene-moving">
        <animate attributeName="r" values="5;14" dur="1.8s" begin={`${delay}s`} repeatCount="indefinite" />
        <animate attributeName="opacity" values="0.35;0" dur="1.8s" begin={`${delay}s`} repeatCount="indefinite" />
      </circle>
      <circle cx={x} cy={y} r="5" fill="white" stroke="var(--color-brand-600)" strokeWidth="2.5" />
    </g>
  );
}

function Plane() {
  // Maxi. The picture points up and to the right, so it is turned to point along +x, and the motion path's
  // rotate="auto" then turns it along the arc.
  return <image href="/brand/maxi/arc.webp" x="-24" y="-14" width="48" height="28" transform="rotate(20)" />;
}

function Clouds() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      <span className="scene-cloud absolute left-[60%] top-[8%] h-3 w-10 rounded-full bg-ink-100" style={{ "--d": "0s", "--t": "9s" } as React.CSSProperties} />
      <span className="scene-cloud absolute left-[25%] top-[30%] h-2.5 w-7 rounded-full bg-ink-100/80" style={{ "--d": "-4s", "--t": "12s" } as React.CSSProperties} />
    </div>
  );
}
