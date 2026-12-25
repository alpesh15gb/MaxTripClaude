import "server-only";
import { createHmac } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { cache } from "react";
import { db } from "@/lib/db";
import { deriveKey } from "@/lib/secret";
import { adminHref } from "@/lib/admin/path";

export type Role = "CUSTOMER" | "ADMIN" | "CORP_ADMIN" | "CORP_APPROVER" | "CORP_TRAVELLER";
export const CORP_ROLES: Role[] = ["CORP_ADMIN", "CORP_APPROVER", "CORP_TRAVELLER"];

const COOKIE = "mt_session";

export interface SessionPayload {
  uid: string;
  role: Role;
  cid?: string | null;
  /** The account's credentialsVersion at sign-in. Raising it (password reset, deactivation) ends the session. */
  cv: number;
  /** This sign-in included the authenticator code. Admin sessions need it while two-step is on. */
  mfa?: boolean;
}

export async function createSession(u: { id: string; role: string; companyId?: string | null; credentialsVersion: number }, opts: { mfa?: boolean } = {}) {
  const p: SessionPayload = { uid: u.id, role: u.role as Role, cid: u.companyId ?? null, cv: u.credentialsVersion, ...(opts.mfa ? { mfa: true } : {}) };
  const token = await new SignJWT({ ...p }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("14d").sign(deriveKey("session"));
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 14 });
  await rememberBrowser(u);
}

/* A browser that signed in to an account before may keep trying when strangers' guesses have used up the
   account's own allowance. The cookie outlives signing out, opens nothing by itself, and ends with the password. */
const KNOWN_COOKIE = "mt_known";
const knownTag = (u: { id: string; credentialsVersion: number }) => createHmac("sha256", deriveKey("known-browser")).update(`${u.id}:${u.credentialsVersion}`).digest("base64url");

async function rememberBrowser(u: { id: string; credentialsVersion: number }) {
  const c = await cookies();
  const tags = (c.get(KNOWN_COOKIE)?.value ?? "").split(".").filter((t) => /^[\w-]{43}$/.test(t));
  const mine = knownTag(u);
  c.set(KNOWN_COOKIE, [mine, ...tags.filter((t) => t !== mine)].slice(0, 5).join("."), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 180 });
}

async function isKnownBrowser(u: { id: string; credentialsVersion: number }) {
  try {
    return ((await cookies()).get(KNOWN_COOKIE)?.value ?? "").split(".").includes(knownTag(u));
  } catch {
    return false; // outside a request
  }
}

export async function destroySession() {
  (await cookies()).delete(COOKIE);
}

export async function readSession(): Promise<SessionPayload | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, deriveKey("session"), { algorithms: ["HS256"] });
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
  if (!user || !user.active || user.credentialsVersion !== s.cv) return null;
  // A session made with the password alone (while two-step was off) ends when two-step is back on.
  if (user.role === "ADMIN" && adminTwoStepOn() && !s.mfa) return null;
  return user;
});

export async function requireAdmin() {
  const u = await currentUser();
  if (!u || u.role !== "ADMIN") redirect(adminHref("/admin/login"));
  return u;
}

/** A signed-in member of an active company. Pending and suspended companies only get the notice page. */
export async function requireCorporate(roles: Role[] = CORP_ROLES) {
  const u = await currentUser();
  if (!u || !CORP_ROLES.includes(u.role as Role) || !u.company) redirect("/corporate/login");
  if (u.company.status !== "ACTIVE") redirect("/corporate/account-status");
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

/** The hash of a random string nobody knows, so an unknown address takes as long to refuse as a wrong password. */
const NOBODY = "$2b$10$difu2cR/uUXOpIeyThc6Bu/yeeBZ54Gq1bNIzkO3qRTp4u5pWd7aS";

/**
 * Password sign-in with a lock after repeated wrong attempts (see auth-throttle.ts).
 * Returns the user, or the message to show.
 */
export async function signInWithPassword(email: string, password: string) {
  const { clientIp, clearFailures, lockedFor, lockMessage, releaseAttempt, reserveAttempt } = await import("./auth-throttle");
  const e = email.trim().toLowerCase();
  const ip = await clientIp();
  // An unknown address (no proxy header) isn't counted, so one shared key can't lock everyone out.
  const account = await db.user.findUnique({ where: { email: e } });
  const known = !!account && (await isKnownBrowser(account));
  const own = [`pair:${e}|${ip}`, known ? `known:${account.id}` : `email:${e}`];
  const keys = [...own, ...(ip !== "unknown" ? [`ip:${ip}`] : [])];
  // The attempt is counted before the password is checked, so guesses sent at the same moment can't
  // all slip in under the limit.
  const mins = (await lockedFor(keys)) || (await reserveAttempt(keys));
  if (mins) return { error: lockMessage(mins) } as const;
  const user = account?.active ? account : null;
  const right = await bcrypt.compare(password, user?.passwordHash ?? NOBODY);
  if (!user?.passwordHash || !right) return { error: null } as const;
  // Only this address's own count is cleared: guesses from elsewhere keep counting.
  await clearFailures([own[0]]);
  await releaseAttempt(keys.slice(1));
  return { user } as const;
}

/* ---------------- Admin two-step sign-in ---------------- */

const TWO_STEP_COOKIE = "mt_2step";

/** Two-step sign-in is on for admins unless ADMIN_2FA=off (an escape hatch for a lost phone). */
export const adminTwoStepOn = () => (process.env.ADMIN_2FA || "required").toLowerCase() !== "off";

/** Names one pending authenticator setup without giving anything of it away. */
const setupMark = (sealed: string) => createHmac("sha256", deriveKey("two-step-setup")).update(sealed).digest("base64url");

/**
 * After the password: remembers who is half signed in until the code is entered, for 10 minutes, or 30 while
 * an authenticator is being set up. A setup is tied to the browser that started it (see ownsSetup).
 */
export async function startTwoStep(u: { id: string; credentialsVersion: number; totpSecret?: string | null }, stage: "code" | "setup") {
  const minutes = stage === "setup" ? 30 : 10;
  const mark = stage === "setup" && u.totpSecret ? { setup: setupMark(u.totpSecret) } : {};
  // Signed with its own key: this cookie only proves the password, so it must never pass as a session.
  const token = await new SignJWT({ uid: u.id, cv: u.credentialsVersion, stage, k: "2step", ...mark }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime(`${minutes}m`).sign(deriveKey("two-step"));
  (await cookies()).set(TWO_STEP_COOKIE, token, { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: adminHref("/admin"), maxAge: minutes * 60 });
}

export async function readTwoStep(): Promise<{ uid: string; cv: number; stage: "code" | "setup"; setup?: string } | null> {
  const token = (await cookies()).get(TWO_STEP_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, deriveKey("two-step"), { algorithms: ["HS256"] });
    if (payload.k !== "2step" || typeof payload.uid !== "string" || typeof payload.cv !== "number") return null;
    return { uid: payload.uid, cv: payload.cv, stage: payload.stage === "setup" ? "setup" : "code", setup: typeof payload.setup === "string" ? payload.setup : undefined };
  } catch {
    return null;
  }
}

/** Whether this browser started the setup that is pending on the account. Another browser never gets to see its key. */
export const ownsSetup = (p: { uid: string; cv: number; stage: string; setup?: string } | null, u: { id: string; credentialsVersion: number; totpSecret: string | null }) =>
  !!p && p.stage === "setup" && p.uid === u.id && p.cv === u.credentialsVersion && !!u.totpSecret && p.setup === setupMark(u.totpSecret);

export async function endTwoStep() {
  (await cookies()).delete({ name: TWO_STEP_COOKIE, path: adminHref("/admin") });
}
