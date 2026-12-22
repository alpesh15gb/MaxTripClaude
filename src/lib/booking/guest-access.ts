import "server-only";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { deriveKey } from "@/lib/secret";
import { allow, callerAddress } from "@/lib/rate-limit";
import { VISITOR_COOKIE } from "@/lib/visitor-cookie";

// Guests (and people on another phone) can open a booking with its reference plus the
// email or mobile it was booked with, like "Manage booking" on airline and OTA sites.
// A successful lookup adds the booking id to a signed cookie; nothing else is granted.

const COOKIE = "mt_bk";
const MAX_IDS = 20;
/** A lookup opens the booking for a day; after that it is looked up again. */
const LIFE_S = 24 * 60 * 60;
const secret = () => deriveKey("guest-booking");

/** Booking id -> when it was looked up (seconds). Each one runs out on its own time. */
async function grants(): Promise<Record<string, number>> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return {};
  try {
    const { payload } = await jwtVerify(token, secret());
    const now = Date.now() / 1000;
    const at = (payload.at ?? {}) as Record<string, unknown>;
    return Object.fromEntries(Object.entries(at).filter((e): e is [string, number] => typeof e[1] === "number" && now - e[1] < LIFE_S));
  } catch {
    return {};
  }
}

export const grantedBookingIds = async () => Object.keys(await grants());

export async function hasGuestAccess(bookingId: string) {
  return bookingId in (await grants());
}

export async function grantGuestAccess(bookingId: string) {
  const at = { ...(await grants()), [bookingId]: Math.floor(Date.now() / 1000) };
  if (Object.keys(at).length > MAX_IDS) return false;
  const token = await new SignJWT({ at }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime(`${LIFE_S}s`).sign(secret());
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: LIFE_S });
  return true;
}

/** Closes everything that was opened on this device without an account. The next page gets a new visitor id. */
export async function forgetGuestBookings() {
  const jar = await cookies();
  jar.delete(COOKIE);
  jar.set(VISITOR_COOKIE, "", { path: "/", maxAge: 0, httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" });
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

// Brute-force guard: a handful of tries per client every 10 minutes, and a limit per booking reference
// however many addresses they come from.
const WINDOW_MS = 10 * 60_000;
const MAX_TRIES = 8;
const MAX_PER_REF = 20;

export const lookupClient = async () => (await callerAddress()) ?? "local";

export function allowLookup(client: string, ref = "", now = Date.now()) {
  const r = normaliseRef(ref).slice(0, 20);
  return allow(`find:${client}`, MAX_TRIES, WINDOW_MS, now) && (!r || allow(`find-ref:${r}`, MAX_PER_REF, WINDOW_MS, now));
}

/** Finds a paid-or-later booking by reference and contact; null when either doesn't match. */
export async function findGuestBooking(ref: string, contact: string) {
  const r = normaliseRef(ref);
  if (r.length < 6) return null;
  const b = await db.booking.findUnique({ where: { ref: r } });
  if (!b || b.status === "DRAFT" || !contactMatches(b, contact)) return null;
  return b;
}
