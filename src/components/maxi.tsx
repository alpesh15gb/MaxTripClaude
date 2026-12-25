// Maxi, the MaxTravel mascot: a folded orange paper plane. Use the poses as they are: no recolouring, stretching
// or redrawing, no face, and never in place of the logo. Kept off checkout, payment and failed-payment screens.
// The pictures are decoration beside text that already says it, so screen readers skip them.
import { cn } from "@/lib/format";

/** Width and height of each file in public/brand/maxi, so the page keeps the space before the picture arrives. */
export const MAXI_POSES = {
  main: [356, 560],
  flying: [640, 341],
  hotel: [494, 560],
  insurance: [387, 560],
  trip: [497, 560],
  visa: [495, 560],
  hello: [438, 480],
  searching: [260, 320],
  sorry: [249, 360],
  namaste: [360, 284],
  done: [240, 240],
} as const;

export type MaxiPose = keyof typeof MAXI_POSES;

/** Set the height (or width) with className; the other side follows. */
export function Maxi({ pose, float, eager, className }: { pose: MaxiPose; float?: boolean; eager?: boolean; className?: string }) {
  const [w, h] = MAXI_POSES[pose];
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/brand/maxi/${pose}.webp`}
      width={w}
      height={h}
      alt=""
      aria-hidden
      draggable={false}
      loading={eager ? undefined : "lazy"}
      decoding="async"
      className={cn("pointer-events-none w-auto max-w-none select-none", float && "maxi-float", className)}
    />
  );
}

/**
 * Maxi in the empty right side of a page's violet banner. Put it first inside the banner's `container-page relative`.
 * Below the desktop width it is small and sits beside the label, above the headline, so nothing moves or is covered.
 */
export function MaxiBanner({ pose, desktop = pose === "flying" ? "lg:top-0 lg:h-28" : "lg:top-6 lg:h-48" }: { pose: MaxiPose; /** Place and height on wide screens. */ desktop?: string }) {
  return (
    <Maxi
      pose={pose}
      eager
      float
      className={cn("absolute -top-7 right-4 sm:right-6 lg:right-12", pose === "flying" ? "h-10" : "h-14", desktop)}
    />
  );
}
