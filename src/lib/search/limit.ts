import "server-only";
import { cookies, headers } from "next/headers";
import { SupplierError } from "@/lib/providers/types";
import { addressOf } from "@/lib/client-ip";
import { isVisitorId, VISITOR_COOKIE } from "@/lib/visitor-cookie";

// Every search that misses the cache is a real TripJack call. A visitor (or a bot) hammering the search
// page would burn through the look-to-book allowance, so live calls are limited per visitor and per
// network address. Cached answers are never limited.
//
// SEARCH_LIMIT_PER_MIN: live searches a visitor may start in a minute (default 20). Each address gets
// four times that, since an office or a mobile network can put many shoppers behind one address.
// SEARCH_LIMIT_PER_MIN=off turns the limit off.

const WINDOW = 60_000;
const off = () => process.env.SEARCH_LIMIT_PER_MIN === "off";
const perVisitor = () => Number(process.env.SEARCH_LIMIT_PER_MIN) || 20;

const g = globalThis as unknown as { __mtSearchLimit?: Map<string, number[]> };
const HITS: Map<string, number[]> = (g.__mtSearchLimit ??= new Map());

export interface Visitor {
  keys: [key: string, max: number][];
}

/** Who is searching: the visitor cookie and the network address. Null outside a request. */
export async function currentVisitor(): Promise<Visitor | null> {
  if (off()) return null;
  try {
    const [c, h] = await Promise.all([cookies(), headers()]);
    const keys: Visitor["keys"] = [];
    const vid = c.get(VISITOR_COOKIE)?.value;
    if (isVisitorId(vid)) keys.push([`v:${vid}`, perVisitor()]);
    const ip = addressOf(h);
    if (ip) keys.push([`ip:${ip}`, perVisitor() * 4]);
    return keys.length ? { keys } : null;
  } catch {
    return null; // not inside a request (background job, warm-up)
  }
}

const recent = (key: string, now: number) => (HITS.get(key) ?? []).filter((t) => now - t < WINDOW);

/** True when the visitor may start another live search now (does not count one). */
export function canSearchLive(v: Visitor | null, now = Date.now()) {
  if (!v || off()) return true;
  return v.keys.every(([k, max]) => recent(k, now).length < max);
}

/** Counts one live search, or throws a friendly error when the visitor is over the limit. */
export function takeLiveSearch(v: Visitor | null, now = Date.now()) {
  if (!v || off()) return;
  if (!canSearchLive(v, now)) {
    throw new SupplierError("You've run a lot of searches in the last minute. Please wait a moment and try again.", "SEARCH_LIMIT");
  }
  for (const [k] of v.keys) HITS.set(k, [...recent(k, now), now]);
  trim();
}

// The oldest entries go first. Emptying the whole map would let a flood of new visitors reset everyone.
function trim() {
  while (HITS.size > 50_000) HITS.delete(HITS.keys().next().value as string);
}

/** Address suggestions fetched per minute: a call goes out as the shopper types, so more than searches. */
const PLACES_PER_MIN = 60;
/** Background work a visitor can set off per minute (filling the fare calendar, neighbouring dates, prefetches). */
const BACKGROUND_PER_MIN = 12;

/** Counts one address lookup. False when this visitor or network address has had enough for now. */
export const takePlaceLookup = (v: Visitor | null, now = Date.now()) => takeSmall("places", PLACES_PER_MIN, v, now);
/** Counts one request that queues background searches. False when this visitor or address has had its share. */
export const takeBackground = (v: Visitor | null, now = Date.now()) => takeSmall("background", BACKGROUND_PER_MIN, v, now);

function takeSmall(kind: string, perMin: number, v: Visitor | null, now: number) {
  if (!v || off()) return true;
  const keys = v.keys.map(([k]) => [`${kind}:${k}`, k.startsWith("ip:") ? perMin * 4 : perMin] as const);
  if (!keys.every(([k, max]) => recent(k, now).length < max)) return false;
  for (const [k] of keys) HITS.set(k, [...recent(k, now), now]);
  trim();
  return true;
}

export function resetSearchLimits() {
  HITS.clear();
}
