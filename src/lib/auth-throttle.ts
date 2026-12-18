import "server-only";
import { headers } from "next/headers";
import { db } from "@/lib/db";

// Slows down password guessing: after too many wrong attempts for one account (or from one address)
// in 15 minutes, sign-in is refused for 15 minutes. A correct sign-in clears the account's count.

const WINDOW_MS = 15 * 60_000;
const LOCK_MS = 15 * 60_000;
const LIMITS: Record<string, number> = { email: 5, ip: 25, code: 5, otp: 5, otpip: 20 };

export async function clientIp() {
  try {
    const h = await headers();
    return (h.get("x-real-ip") || h.get("x-forwarded-for")?.split(",")[0] || "").trim() || "unknown";
  } catch {
    return "unknown";
  }
}

const limitFor = (key: string) => LIMITS[key.split(":")[0]] ?? 5;

/** Minutes left on a lock for any of the keys, or 0 when sign-in may go ahead. */
export async function lockedFor(keys: string[]) {
  const rows = await db.authThrottle.findMany({ where: { key: { in: keys } } });
  const now = Date.now();
  const until = Math.max(0, ...rows.map((r) => r.lockedUntil?.getTime() ?? 0));
  return until > now ? Math.ceil((until - now) / 60_000) : 0;
}

export async function recordFailure(keys: string[]) {
  const now = new Date();
  for (const key of keys) {
    const r = await db.authThrottle.findUnique({ where: { key } });
    const fresh = !r || now.getTime() - r.firstAt.getTime() > WINDOW_MS;
    const count = fresh ? 1 : r!.count + 1;
    const lockedUntil = count >= limitFor(key) ? new Date(now.getTime() + LOCK_MS) : fresh ? null : r!.lockedUntil;
    await db.authThrottle.upsert({
      where: { key },
      create: { key, count, firstAt: now, lockedUntil },
      update: { count, firstAt: fresh ? now : r!.firstAt, lockedUntil },
    });
  }
}

export async function clearFailures(keys: string[]) {
  await db.authThrottle.deleteMany({ where: { key: { in: keys } } });
}

export const lockMessage = (mins: number) => `Too many attempts. For your security, please wait ${mins} minute${mins === 1 ? "" : "s"} and try again.`;
