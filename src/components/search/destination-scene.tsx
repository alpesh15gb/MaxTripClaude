// The destination's monuments, animated, while its flights are being searched. Rendered on the server
// only: the drawings stay out of the browser's JavaScript.
import { AIRPORT_BY_CODE } from "@/lib/providers/mock/data";
import { drawScene, sceneFor } from "@/lib/scenes";
import { cn } from "@/lib/format";

const PICTURE = "h-44 overflow-hidden rounded-xl sm:h-56 lg:h-60";
// Under the picture on phones, where it would hide a monument; in the corner of the sky from there up.
const CAPTION = "mt-2 sm:absolute sm:left-3.5 sm:top-3.5 sm:mt-0 sm:max-w-[calc(100%-1.75rem)] sm:rounded-xl sm:bg-white/85 sm:px-3 sm:py-1.5 sm:shadow-soft";

export function DestinationScene({ to, className }: { to: string; className?: string }) {
  const airport = AIRPORT_BY_CODE[to];
  const scene = sceneFor(airport ?? { code: to });
  return (
    <div className={cn("relative mt-4 select-none", className)} aria-hidden data-scene={to}>
      <div className={PICTURE}>
        <svg viewBox="0 0 1200 260" preserveAspectRatio="xMidYMax slice" className="ds block h-full w-full" dangerouslySetInnerHTML={{ __html: drawScene(scene.spec) }} />
      </div>
      <div className={CAPTION}>
        <p className="truncate text-sm font-extrabold leading-tight text-ink-900">{airport?.city ?? to}</p>
        <p className="truncate text-[0.6875rem] font-semibold leading-snug text-ink-600">{scene.places.join(" · ") || "\u00a0"}</p>
      </div>
    </div>
  );
}

/** Empty sky of the same size, for the moment before the page knows the destination. */
export function DestinationSceneSky() {
  return (
    <div className="mt-4" aria-hidden>
      <div className={cn(PICTURE, "ds-sky")} />
      <div className="mt-2 h-[2.0625rem] sm:hidden" />
    </div>
  );
}
