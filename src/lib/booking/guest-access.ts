import "server-only";
import { SignJWT, jwtVerify } from "jose";
import { cookies, headers } from "next/headers";
import { db } from "@/lib/db";

// Guests (and people on another phone) can open a booking with its reference plus the
// email or mobile it was booked with, like "Manage booking" on airline and OTA sites.
// A successful lookup adds the booking id to a signed cookie; nothing else is granted.

const COOKIE = "mt_bk";
const MAX_IDS = 20;
const secret = () => new TextEncoder().encode(process.env.AUTH_SECRET || "dev-secret-dev-secret-dev-secret-123");

export async function grantedBookingIds(): Promise<string[]> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return [];
  try {
    const { payload } = await jwtVerify(token, secret());
    return Array.isArray(payload.ids) ? (payload.ids as unknown[]).filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export async function hasGuestAccess(bookingId: string) {
  return (await grantedBookingIds()).includes(bookingId);
}

export async function grantGuestAccess(bookingId: string) {
  const ids = [bookingId, ...(await grantedBookingIds()).filter((x) => x !== bookingId)].slice(0, MAX_IDS);
  const token = await new SignJWT({ ids }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("30d").sign(secret());
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 30 });
}

const digits = (s: string) => s.replace(/\D/g, "");

/** True when `contact` is the booking's email (any case) or the last 10 digits of its mobile. */
export function contactMatches(b: { contactEmail: string | null; contactPhone: string | null }, contact: string) {
  const c = contact.trim();
  if (!c) return false;
  if (c.includes("@")) return !!b.contactEmail && b.contactEmail.trim().toLowerCase() === c.toLowerCase();
  const d = digits(c);
  if (d.length < 10 || !b.contactPhone) return false;
  return digits(b.contactPhone).slice(-10) === d.slice(-10);
}

export const normaliseRef = (ref: string) => ref.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");

// Brute-force guard: a handful of tries per client every 10 minutes.
const WINDOW_MS = 10 * 60_000;
const MAX_TRIES = 8;
const g = globalThis as unknown as { __mtFindTries?: Map<string, number[]> };
const tries = (g.__mtFindTries ??= new Map());

export async function lookupClient() {
  const h = await headers();
  return (h.get("x-forwarded-for")?.split(",")[0] || h.get("x-real-ip") || "local").trim();
}

export function allowLookup(client: string, now = Date.now()) {
  const list = (tries.get(client) ?? []).filter((t: number) => now - t < WINDOW_MS);
  if (list.length >= MAX_TRIES) {
    tries.set(client, list);
    return false;
  }
  list.push(now);
  tries.set(client, list);
  if (tries.size > 5000) for (const k of [...tries.keys()].slice(0, 1000)) tries.delete(k);
  return true;
}

/** Finds a paid-or-later booking by reference and contact; null when either doesn't match. */
export async function findGuestBooking(ref: string, contact: string) {
  const r = normaliseRef(ref);
  if (r.length < 6) return null;
  const b = await db.booking.findUnique({ where: { ref: r } });
  if (!b || b.status === "DRAFT" || !contactMatches(b, contact)) return null;
  return b;
}
