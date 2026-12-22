import "server-only";
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { deriveKey } from "@/lib/secret";
import { clientIp, lockedFor, lockMessage, reserveAttempt } from "@/lib/auth-throttle";
import { afterReply } from "@/lib/after-reply";
import { allow, hasRoom } from "@/lib/rate-limit";
import { indianMobile, sendOtpSms, smsEnabled } from "@/lib/messaging";

// Sign in with a code sent to a mobile number. The number must have been confirmed first, with a code,
// from the account page: anyone can type any number when they open an account. Off until OTP_LOGIN=on
// and SMS is set up. Admin and corporate accounts keep their password sign-in.

const CODE_MINUTES = 10;
const MAX_TRIES = 5;
const RESEND_SECONDS = 30;
const PER_HOUR = 5;

export const otpLoginEnabled = () => (process.env.OTP_LOGIN || "").toLowerCase() === "on" && smsEnabled();

const hashCode = (mobile: string, purpose: string, code: string) => createHmac("sha256", deriveKey("otp")).update(`${purpose}:${mobile}:${code}`).digest("hex");

async function customerByMobile(mobile: string) {
  const users = await db.user.findMany({ where: { phone: { endsWith: mobile }, phoneVerifiedAt: { not: null }, role: "CUSTOMER", active: true }, take: 2 });
  // A number on two accounts can't say which one to open, so it can't be used to sign in.
  return users.length === 1 && indianMobile(users[0].phone) === mobile ? users[0] : null;
}

export type OtpRequest = { ok: true; mobile: string } | { ok: false; error: string };

/** Limits shared by every code request. They count the number, whether or not it has an account. */
async function maySend(raw: string, now: Date): Promise<OtpRequest> {
  const mobile = indianMobile(raw);
  if (!mobile) return { ok: false, error: "Enter a valid 10-digit Indian mobile number." };
  const ip = await clientIp();
  if (ip !== "unknown") {
    // Every request counts toward the address limit, so one visitor can't send codes to many numbers.
    const keys = [`otpip:${ip}`];
    const mins = (await lockedFor(keys)) || (await reserveAttempt(keys));
    if (mins) return { ok: false, error: lockMessage(mins) };
  }
  const t = now.getTime();
  if (!hasRoom(`otp-again:${mobile}`, 1, RESEND_SECONDS * 1000, t)) return { ok: false, error: "We've just sent a code. Please wait half a minute before asking for another." };
  if (!allow(`otp-hour:${mobile}`, PER_HOUR, 3600_000, t)) return { ok: false, error: "Too many codes asked for this number. Please try again in an hour, or log in with your email." };
  allow(`otp-again:${mobile}`, 1, RESEND_SECONDS * 1000, t);
  return { ok: true, mobile };
}

async function sendCode(mobile: string, purpose: string, now: Date) {
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const row = await db.otpCode.create({ data: { phone: mobile, purpose, codeHash: hashCode(mobile, purpose, code), expiresAt: new Date(now.getTime() + CODE_MINUTES * 60_000) } });
  try {
    await sendOtpSms(mobile, code);
  } catch (e) {
    await db.otpCode.deleteMany({ where: { id: row.id } });
    throw e;
  }
}

/** Sends a code when the number belongs to one customer account. The answer is the same either way. */
export async function requestLoginOtp(raw: string, now = new Date()): Promise<OtpRequest> {
  if (!otpLoginEnabled()) return { ok: false, error: "Sign-in by mobile isn't available right now. Please log in with your email." };
  const r = await maySend(raw, now);
  if (!r.ok) return r;
  await afterReply("otp-sms", async () => {
    if (await customerByMobile(r.mobile)) await sendCode(r.mobile, "LOGIN", now);
  });
  return r;
}

/** Checks a code against the newest one sent. Each code allows a few tries, counted before it is compared. */
async function codeMatches(mobile: string, purpose: string, typed: string, now: Date) {
  const row = await db.otpCode.findFirst({ where: { phone: mobile, purpose, expiresAt: { gt: now } }, orderBy: { createdAt: "desc" } });
  if (!row) return false;
  const tried = await db.otpCode.updateMany({ where: { id: row.id, attempts: { lt: MAX_TRIES } }, data: { attempts: { increment: 1 } } });
  if (!tried.count) return false;
  const a = Buffer.from(row.codeHash, "hex");
  const b = Buffer.from(hashCode(mobile, purpose, typed), "hex");
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
  // Works once, even when it is sent twice at the same moment.
  return (await db.otpCode.deleteMany({ where: { id: row.id } })).count === 1;
}

const WRONG = { error: "That code isn't right, or it has expired. Check the SMS or ask for a new code." } as const;

async function tryLimit() {
  // Counted against the address, not the number: otherwise anyone could lock the number's owner out.
  const ip = await clientIp();
  if (ip === "unknown") return 0;
  const keys = [`otptry:${ip}`];
  return (await lockedFor(keys)) || (await reserveAttempt(keys));
}

/** Checks a code. Returns the customer to sign in, or the message to show. */
export async function verifyLoginOtp(raw: string, code: string, now = new Date()) {
  const mobile = indianMobile(raw);
  const clean = code.replace(/\D/g, "");
  if (!mobile || clean.length !== 6) return { error: "Enter the 6-digit code we sent you." } as const;
  const mins = await tryLimit();
  if (mins) return { error: lockMessage(mins) } as const;
  if (!(await codeMatches(mobile, "LOGIN", clean, now))) return WRONG;
  const user = await customerByMobile(mobile);
  return user ? ({ user } as const) : WRONG;
}

/* ---------------- Confirming a number from the account page ---------------- */

export async function requestPhoneCode(userId: string, raw: string, now = new Date()): Promise<OtpRequest> {
  if (!otpLoginEnabled()) return { ok: false, error: "We can't send codes right now. Please try again later." };
  const r = await maySend(raw, now);
  if (!r.ok) return r;
  try {
    await sendCode(r.mobile, `VERIFY:${userId}`, now);
  } catch (e) {
    console.error("[otp-sms] failed:", (e as Error).message);
    return { ok: false, error: "We couldn't send the code just now. Please try again in a few minutes." };
  }
  return r;
}

/** Puts the confirmed number on this account. The newest proof wins, so it stops working for any other account. */
export async function confirmPhone(userId: string, raw: string, code: string, now = new Date()): Promise<{ ok: true } | { ok: false; error: string }> {
  const mobile = indianMobile(raw);
  const clean = code.replace(/\D/g, "");
  if (!mobile || clean.length !== 6) return { ok: false, error: "Enter the 6-digit code we sent you." };
  const mins = await tryLimit();
  if (mins) return { ok: false, error: lockMessage(mins) };
  if (!(await codeMatches(mobile, `VERIFY:${userId}`, clean, now))) return { ok: false, error: WRONG.error };
  await db.$transaction([
    db.user.updateMany({ where: { phone: { endsWith: mobile }, id: { not: userId } }, data: { phoneVerifiedAt: null } }),
    db.user.update({ where: { id: userId }, data: { phone: mobile, phoneVerifiedAt: now } }),
  ]);
  return { ok: true };
}
