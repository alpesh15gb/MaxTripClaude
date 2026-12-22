import "server-only";
import { db } from "@/lib/db";
import { callerAddress } from "@/lib/rate-limit";

// Slows down password guessing: after too many wrong attempts in 15 minutes, sign-in is refused for 15
// minutes. The strict limit counts one account from one address ("pair"), so a stranger's guesses don't
// lock the owner out. A looser one covers the account from everywhere ("email"), and one the address.
// New accounts are limited per address too (signup).

const WINDOW_MS = 15 * 60_000;
const LOCK_MS = 15 * 60_000;
const LIMITS: Record<string, number> = { pair: 5, email: 30, known: 10, ip: 25, code: 5, otpip: 20, otptry: 20, signup: 10, reset: 5, resetip: 20 };

/** The caller's address (an IPv6 customer counts as one /64), or "unknown". */
export const clientIp = async () => (await callerAddress()) ?? "unknown";

const limitFor = (key: string) => LIMITS[key.split(":")[0]] ?? 5;

/** Minutes left on a lock for any of the keys, or 0 when sign-in may go ahead. */
export async function lockedFor(keys: string[]) {
  const rows = await db.authThrottle.findMany({ where: { key: { in: keys } } });
  const now = Date.now();
  const until = Math.max(0, ...rows.map((r) => r.lockedUntil?.getTime() ?? 0));
  return until > now ? Math.ceil((until - now) / 60_000) : 0;
}

/**
 * Counts one attempt for each key and locks a key that reaches its limit. The count is raised inside
 * the database, so attempts arriving together are all counted. Returns the new counts.
 */
export async function recordFailure(keys: string[]) {
  const counts: Record<string, number> = {};
  for (const key of keys) {
    const now = new Date();
    // An old window starts again from zero, unless a lock is still running.
    await db.authThrottle.updateMany({
      where: { key, firstAt: { lt: new Date(now.getTime() - WINDOW_MS) }, OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }] },
      data: { count: 0, firstAt: now, lockedUntil: null },
    });
    const r = await db.authThrottle.upsert({ where: { key }, create: { key, count: 1, firstAt: now }, update: { count: { increment: 1 } } });
    counts[key] = r.count;
    if (r.count >= limitFor(key)) await db.authThrottle.updateMany({ where: { key }, data: { lockedUntil: new Date(now.getTime() + LOCK_MS) } });
  }
  return counts;
}

/** Counts an attempt before it is checked. Returns the minutes to wait when it is over the limit, else 0. */
export async function reserveAttempt(keys: string[]) {
  const counts = await recordFailure(keys);
  return keys.some((k) => counts[k] > limitFor(k)) ? LOCK_MS / 60_000 : 0;
}

/** Gives back an attempt that turned out to be right (used for the address, which other people may share). */
export async function releaseAttempt(keys: string[]) {
  for (const key of keys) {
    await db.authThrottle.updateMany({ where: { key, count: { gt: 0 } }, data: { count: { decrement: 1 } } });
    await db.authThrottle.updateMany({ where: { key, count: { lt: limitFor(key) } }, data: { lockedUntil: null } });
  }
}

/** Limits new accounts from one address. Returns the message to show, or null to go ahead. */
export async function signupLimit() {
  const ip = await clientIp();
  if (ip === "unknown") return null;
  const keys = [`signup:${ip}`];
  const mins = (await lockedFor(keys)) || (await reserveAttempt(keys));
  return mins ? lockMessage(mins) : null;
}

export async function clearFailures(keys: string[]) {
  await db.authThrottle.deleteMany({ where: { key: { in: keys } } });
}

/** Ends every sign-in lock on an account, for example after its owner chose a new password. */
export async function clearSignInLocks(email: string) {
  await db.authThrottle.deleteMany({ where: { OR: [{ key: `email:${email}` }, { key: { startsWith: `pair:${email}|` } }] } });
}

export const lockMessage = (mins: number) => `Too many attempts. For your security, please wait ${mins} minute${mins === 1 ? "" : "s"} and try again.`;
