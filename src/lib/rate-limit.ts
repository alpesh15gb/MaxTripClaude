import "server-only";
import { headers } from "next/headers";
import { addressOf } from "@/lib/client-ip";

// Small in-memory limits for public actions that cost something (supplier calls, gateway calls, rows,
// guesses). One app process serves the site, so a map is enough; sign-in limits live in the database.

const g = globalThis as unknown as { __mtRate?: Map<string, number[]> };
const HITS: Map<string, number[]> = (g.__mtRate ??= new Map());
const MAX_KEYS = 50_000;

/** Counts one use of `key`. False when it already had `max` in the window (that try isn't counted). */
export function allow(key: string, max: number, windowMs: number, now = Date.now()) {
  const list = (HITS.get(key) ?? []).filter((t) => now - t < windowMs);
  const ok = list.length < max;
  if (ok) list.push(now);
  HITS.delete(key);
  HITS.set(key, list);
  // The least recently used keys go first, so filling the map can't reset someone else's count at will.
  while (HITS.size > MAX_KEYS) HITS.delete(HITS.keys().next().value as string);
  return ok;
}

/** Whether `key` still has room, without counting anything. */
export const hasRoom = (key: string, max: number, windowMs: number, now = Date.now()) => (HITS.get(key) ?? []).filter((t) => now - t < windowMs).length < max;

/** The caller's network address, or null outside a request or when no proxy header names it. */
export async function callerAddress() {
  try {
    return addressOf(await headers());
  } catch {
    return null;
  }
}

/** The same limit for the current request's network address. */
export async function allowAddress(kind: string, max: number, windowMs: number) {
  const ip = await callerAddress();
  return ip ? allow(`${kind}:${ip}`, max, windowMs) : true;
}

export const resetRateLimits = () => HITS.clear();
