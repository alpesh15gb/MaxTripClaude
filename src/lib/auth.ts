import "server-only";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { cache } from "react";
import { db } from "@/lib/db";

export type Role = "CUSTOMER" | "ADMIN" | "CORP_ADMIN" | "CORP_APPROVER" | "CORP_TRAVELLER";
export const CORP_ROLES: Role[] = ["CORP_ADMIN", "CORP_APPROVER", "CORP_TRAVELLER"];

const COOKIE = "mt_session";
const secret = () => new TextEncoder().encode(process.env.AUTH_SECRET || "dev-secret-dev-secret-dev-secret-123");

export interface SessionPayload {
  uid: string;
  role: Role;
  cid?: string | null;
}

export async function createSession(p: SessionPayload) {
  const token = await new SignJWT({ ...p }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("14d").sign(secret());
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 14 });
}

export async function destroySession() {
  (await cookies()).delete(COOKIE);
}

export async function readSession(): Promise<SessionPayload | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    return payload as unknown as SessionPayload;
  } catch {
    return null;
  }
}

/** Current user (with company) or null. Cached per request. */
export const currentUser = cache(async () => {
  const s = await readSession();
  if (!s) return null;
  const user = await db.user.findUnique({ where: { id: s.uid }, include: { company: { include: { policy: true } } } });
  if (!user || !user.active) return null;
  return user;
});

export async function requireAdmin() {
  const u = await currentUser();
  if (!u || u.role !== "ADMIN") redirect("/admin/login");
  return u;
}

export async function requireCorporate(roles: Role[] = CORP_ROLES) {
  const u = await currentUser();
  if (!u || !CORP_ROLES.includes(u.role as Role) || !u.company) redirect("/corporate/login");
  if (!roles.includes(u.role as Role)) redirect("/corporate");
  return u as typeof u & { company: NonNullable<typeof u.company> };
}

export async function requireCustomer(next = "/trips") {
  const u = await currentUser();
  if (!u) redirect(`/login?next=${encodeURIComponent(next)}`);
  return u;
}

export const hashPassword = (p: string) => bcrypt.hash(p, 10);
export const checkPassword = (p: string, h?: string | null) => (h ? bcrypt.compare(p, h) : Promise.resolve(false));

export async function authenticate(email: string, password: string) {
  const user = await db.user.findUnique({ where: { email: email.trim().toLowerCase() } });
  if (!user || !user.active || !(await checkPassword(password, user.passwordHash))) return null;
  return user;
}

/**
 * Password sign-in with a lock after repeated wrong attempts (per account and per address).
 * Returns the user, or the message to show.
 */
export async function signInWithPassword(email: string, password: string) {
  const { clientIp, clearFailures, lockedFor, lockMessage, recordFailure } = await import("./auth-throttle");
  const e = email.trim().toLowerCase();
  const ip = await clientIp();
  // An unknown address (no proxy header) isn't counted, so one shared key can't lock everyone out.
  const keys = [`email:${e}`, ...(ip !== "unknown" ? [`ip:${ip}`] : [])];
  const mins = await lockedFor(keys);
  if (mins) return { error: lockMessage(mins) } as const;
  const user = await authenticate(e, password);
  if (!user) {
    await recordFailure(keys);
    return { error: null } as const;
  }
  await clearFailures([keys[0]]);
  return { user } as const;
}

/* ---------------- Admin two-step sign-in ---------------- */

const TWO_STEP_COOKIE = "mt_2step";

/** Two-step sign-in is on for admins unless ADMIN_2FA=off (an escape hatch for a lost phone). */
export const adminTwoStepOn = () => (process.env.ADMIN_2FA || "required").toLowerCase() !== "off";

/** After the password: remembers who is half signed in for 10 minutes, until the code is entered. */
export async function startTwoStep(uid: string, stage: "code" | "setup") {
  const token = await new SignJWT({ uid, stage, k: "2step" }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("10m").sign(secret());
  (await cookies()).set(TWO_STEP_COOKIE, token, { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/admin", maxAge: 600 });
}

export async function readTwoStep(): Promise<{ uid: string; stage: "code" | "setup" } | null> {
  const token = (await cookies()).get(TWO_STEP_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    if (payload.k !== "2step" || typeof payload.uid !== "string") return null;
    return { uid: payload.uid, stage: payload.stage === "setup" ? "setup" : "code" };
  } catch {
    return null;
  }
}

export async function endTwoStep() {
  (await cookies()).delete({ name: TWO_STEP_COOKIE, path: "/admin" });
}
