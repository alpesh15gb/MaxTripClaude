import "server-only";
// One queue for every supplier search nobody is waiting for (popular routes, neighbouring dates).
// Runs one search at a time with a gap, and stops for the day once SEARCH_BACKGROUND_PER_DAY
// searches have run (default 300), because suppliers watch how many searches turn into bookings.
// SEARCH_BACKGROUND=off turns all of it off; shopper searches and prefetch are not affected.

type Job = { key: string; run: () => Promise<unknown> };
const g = globalThis as unknown as {
  __mtBg?: { queue: Job[]; keys: Set<string>; busy: boolean; day: string; used: number; done: number; skipped: number };
};
const B = (g.__mtBg ??= { queue: [], keys: new Set(), busy: false, day: "", used: 0, done: 0, skipped: 0 });

const today = () => new Date().toISOString().slice(0, 10);
export const backgroundOn = () => process.env.SEARCH_BACKGROUND !== "off" && process.env.SUPPLIER_MODE === "tripjack";
const perDay = () => Math.max(0, Number(process.env.SEARCH_BACKGROUND_PER_DAY ?? 300) || 0);
const gapMs = () => Math.max(500, Number(process.env.SEARCH_BACKGROUND_GAP_MS) || 3500);

function budgetLeft() {
  if (B.day !== today()) {
    B.day = today();
    B.used = 0;
  }
  return perDay() - B.used;
}

/**
 * Adds a background search. `run` should resolve to "started" when it really called the supplier
 * (that's what counts against the daily budget) and anything else when the cache already had it.
 */
export function enqueue(key: string, run: () => Promise<unknown>, opts: { force?: boolean } = {}) {
  if (!opts.force && !backgroundOn()) return false;
  if (B.keys.has(key) || B.queue.length >= 200) return false;
  B.keys.add(key);
  B.queue.push({ key, run });
  void pump();
  return true;
}

async function pump() {
  if (B.busy) return;
  B.busy = true;
  try {
    while (B.queue.length) {
      if (budgetLeft() <= 0) {
        B.skipped += B.queue.length;
        B.queue.length = 0;
        B.keys.clear();
        break;
      }
      const job = B.queue.shift()!;
      B.keys.delete(job.key);
      let state: unknown;
      try {
        state = await job.run();
      } catch (e) {
        console.warn("[background] search failed:", (e as Error).message);
      }
      if (state === "started") {
        B.used++;
        B.done++;
        await new Promise((r) => setTimeout(r, gapMs()));
      }
    }
  } finally {
    B.busy = false;
  }
}

export function backgroundStats() {
  budgetLeft();
  return { on: backgroundOn(), queued: B.queue.length, usedToday: B.used, perDay: perDay(), done: B.done, skipped: B.skipped };
}

/** Tests only. */
export function resetBackground() {
  B.queue.length = 0;
  B.keys.clear();
  B.busy = false;
  B.day = "";
  B.used = B.done = B.skipped = 0;
}
