import type { HotelPenalty } from "./types";

/**
 * What a hotel keeps if the stay is cancelled at `at`, from the penalty slabs the hotel gave at review.
 * Each slab says the amount charged when cancelling between `from` and `to` (epoch ms). Outside every
 * slab (for example after the last one, close to check-in) the whole amount is charged. With no slabs
 * at all the charge is unknown, which returns undefined so the caller can decide what to do.
 */
export function hotelPenaltyAt(penalties: HotelPenalty[] | undefined, paid: number, at = Date.now()): number | undefined {
  if (!penalties?.length) return undefined;
  for (const p of penalties) {
    const from = p.from ?? -Infinity;
    const to = p.to ?? Infinity;
    if (from <= at && at < to) return Math.min(paid, Math.max(0, p.amount));
  }
  return paid;
}
