import "server-only";
// Small in-process cache for supplier searches (one app container, no extra services).
//
// - Stale-while-revalidate: a fresh entry is served as is; a stale-but-usable entry is served at once
//   and refreshed in the background; anything older is fetched again while the shopper waits.
// - In-flight de-duplication: two requests for the same search share one supplier call. This is also
//   what makes "prefetch while the shopper is still filling the form" work: the results page simply
//   joins the call that is already running.
// - Bounded by an approximate byte budget (SEARCH_CACHE_MB, default 48 MB) with least-recently-used
//   eviction, so it can't grow on a small VPS.
//
// Prices shown from here are always re-checked with the supplier before a booking is created.

type Entry = { v: unknown; at: number; bytes: number };

const MB = 1024 * 1024;
const budget = () => Math.max(4, Number(process.env.SEARCH_CACHE_MB) || 48) * MB;

interface Store {
  map: Map<string, Entry>;
  inflight: Map<string, Promise<unknown>>;
  bytes: number;
  hits: number;
  stale: number;
  misses: number;
  joined: number;
}

// Survive Next.js dev hot reloads and keep one store per process.
const g = globalThis as unknown as { __mtSearchCache?: Store };
const S: Store = (g.__mtSearchCache ??= { map: new Map(), inflight: new Map(), bytes: 0, hits: 0, stale: 0, misses: 0, joined: 0 });

function sizeOf(v: unknown) {
  try {
    return JSON.stringify(v)?.length ?? 64;
  } catch {
    return 64 * 1024;
  }
}

function put(key: string, v: unknown) {
  const old = S.map.get(key);
  if (old) {
    S.bytes -= old.bytes;
    S.map.delete(key);
  }
  const bytes = sizeOf(v);
  if (bytes > budget() / 4) return; // one huge reply must not wipe everything else
  S.map.set(key, { v, at: Date.now(), bytes });
  S.bytes += bytes;
  for (const [k, e] of S.map) {
    if (S.bytes <= budget()) break;
    S.map.delete(k);
    S.bytes -= e.bytes;
  }
}

export interface CachePolicy {
  /** Served without a supplier call while younger than this (ms). */
  freshMs: number;
  /** Served at once (and refreshed in the background) while younger than this (ms). */
  staleMs: number;
}

export interface Cached<T> {
  value: T;
  /** When the supplier produced this answer. */
  at: number;
  source: "fresh" | "stale" | "live" | "joined";
}

function run<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  const running = S.inflight.get(key) as Promise<T> | undefined;
  if (running) return running;
  const p = fetcher()
    .then((v) => {
      put(key, v);
      return v;
    })
    .finally(() => S.inflight.delete(key));
  S.inflight.set(key, p);
  return p;
}

/** Returns a cached answer when it is recent enough, otherwise calls the supplier (shared with any identical call already running). */
export async function cached<T>(key: string, policy: CachePolicy, fetcher: () => Promise<T>, opts: { bypass?: boolean } = {}): Promise<Cached<T>> {
  const e = S.map.get(key);
  const age = e ? Date.now() - e.at : Infinity;
  if (e && !opts.bypass && age < policy.staleMs) {
    // LRU touch
    S.map.delete(key);
    S.map.set(key, e);
    if (age < policy.freshMs) {
      S.hits++;
      return { value: e.v as T, at: e.at, source: "fresh" };
    }
    S.stale++;
    run(key, fetcher).catch(() => {}); // refresh quietly; keep serving the stale copy
    return { value: e.v as T, at: e.at, source: "stale" };
  }
  const joining = S.inflight.has(key);
  if (joining) S.joined++;
  else S.misses++;
  const value = await run(key, fetcher);
  return { value, at: S.map.get(key)?.at ?? Date.now(), source: joining ? "joined" : "live" };
}

/** Starts a search in the background so a later identical request finds it ready (or running). */
export function warm<T>(key: string, policy: CachePolicy, fetcher: () => Promise<T>) {
  const e = S.map.get(key);
  if (e && Date.now() - e.at < policy.freshMs) return "cached" as const;
  if (S.inflight.has(key)) return "running" as const;
  run(key, fetcher).catch(() => {});
  return "started" as const;
}

/** Reads an entry without calling the supplier (used for the fare calendar). */
export function peek<T>(key: string, maxAgeMs: number): { value: T; at: number } | null {
  const e = S.map.get(key);
  if (!e || Date.now() - e.at > maxAgeMs) return null;
  return { value: e.v as T, at: e.at };
}

export function invalidate(key: string) {
  const e = S.map.get(key);
  if (!e) return;
  S.map.delete(key);
  S.bytes -= e.bytes;
}

export function cacheStats() {
  return { entries: S.map.size, mb: +(S.bytes / MB).toFixed(1), budgetMb: budget() / MB, hits: S.hits, stale: S.stale, misses: S.misses, joined: S.joined, running: S.inflight.size };
}

/** Test helper. */
export function clearSearchCache() {
  S.map.clear();
  S.inflight.clear();
  S.bytes = 0;
  S.hits = S.stale = S.misses = S.joined = 0;
}
