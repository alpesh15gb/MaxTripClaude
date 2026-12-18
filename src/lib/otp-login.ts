import "server-only";
import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { clearFailures, clientIp, lockedFor, lockMessage, recordFailure } from "@/lib/auth-throttle";
import { indianMobile, sendOtpSms, smsEnabled } from "@/lib/messaging";

// Sign in with a code sent to the mobile number on a customer account. Off until OTP_LOGIN=on and SMS is set up.
// Admin and corporate accounts keep their password sign-in.

const CODE_MINUTES = 10;
const MAX_TRIES = 5;
const RESEND_SECONDS = 30;
const PER_HOUR = 5;

export const otpLoginEnabled = () => (process.env.OTP_LOGIN || "").toLowerCase() === "on" && smsEnabled();

const pepper = () => process.env.AUTH_SECRET || "dev-secret-dev-secret-dev-secret-123";
const hashCode = (mobile: string, code: string) => createHash("sha256").update(`${pepper()}:${mobile}:${code}`).digest("hex");

async function customerByMobile(mobile: string) {
  const users = await db.user.findMany({ where: { phone: { endsWith: mobile }, role: "CUSTOMER", active: true }, take: 2 });
  // A number on two accounts can't say which one to open, so it can't be used to sign in.
  return users.length === 1 && indianMobile(users[0].phone) === mobile ? users[0] : null;
}

export type OtpRequest = { ok: true; mobile: string } | { ok: false; error: string };

/** Sends a code when the number belongs to one customer account. The answer is the same either way. */
export async function requestLoginOtp(raw: string, now = new Date()): Promise<OtpRequest> {
  if (!otpLoginEnabled()) return { ok: false, error: "Sign-in by mobile isn't available right now. Please log in with your email." };
  const mobile = indianMobile(raw);
  if (!mobile) return { ok: false, error: "Enter a valid 10-digit Indian mobile number." };
  const ip = await clientIp();
  const keys = [`otp:${mobile}`, ...(ip !== "unknown" ? [`otpip:${ip}`] : [])];
  const mins = await lockedFor(keys);
  if (mins) return { ok: false, error: lockMessage(mins) };
  const recent = await db.otpCode.findMany({ where: { phone: mobile, purpose: "LOGIN", createdAt: { gt: new Date(now.getTime() - 3600_000) } }, orderBy: { createdAt: "desc" } });
  if (recent[0] && now.getTime() - recent[0].createdAt.getTime() < RESEND_SECONDS * 1000) return { ok: false, error: "We've just sent a code. Please wait half a minute before asking for another." };
  if (recent.length >= PER_HOUR) return { ok: false, error: "Too many codes asked for this number. Please try again in an hour, or log in with your email." };
  // Every request counts toward the address limit, so one visitor can't send codes to many numbers.
  if (ip !== "unknown") await recordFailure([`otpip:${ip}`]);
  const user = await customerByMobile(mobile);
  if (!user) return { ok: true, mobile };
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await db.otpCode.create({ data: { phone: mobile, purpose: "LOGIN", codeHash: hashCode(mobile, code), expiresAt: new Date(now.getTime() + CODE_MINUTES * 60_000) } });
  try {
    await sendOtpSms(mobile, code);
  } catch (e) {
    console.error("OTP SMS failed", e);
    await db.otpCode.deleteMany({ where: { phone: mobile, purpose: "LOGIN" } });
    return { ok: false, error: "We couldn't send the code just now. Please log in with your email." };
  }
  return { ok: true, mobile };
}

/** Checks a code. Returns the customer to sign in, or the message to show. */
export async function verifyLoginOtp(raw: string, code: string, now = new Date()) {
  const mobile = indianMobile(raw);
  const clean = code.replace(/\D/g, "");
  if (!mobile || clean.length !== 6) return { error: "Enter the 6-digit code we sent you." } as const;
  const keys = [`otp:${mobile}`];
  const mins = await lockedFor(keys);
  if (mins) return { error: lockMessage(mins) } as const;
  const row = await db.otpCode.findFirst({ where: { phone: mobile, purpose: "LOGIN", expiresAt: { gt: now } }, orderBy: { createdAt: "desc" } });
  const wrong = { error: "That code isn't right, or it has expired. Check the SMS or ask for a new code." } as const;
  if (!row || row.attempts >= MAX_TRIES) {
    await recordFailure(keys);
    return wrong;
  }
  const a = Buffer.from(row.codeHash, "hex");
  const b = Buffer.from(hashCode(mobile, clean), "hex");
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    await db.otpCode.update({ where: { id: row.id }, data: { attempts: { increment: 1 } } });
    await recordFailure(keys);
    return wrong;
  }
  await db.otpCode.deleteMany({ where: { phone: mobile, purpose: "LOGIN" } });
  const user = await customerByMobile(mobile);
  if (!user) return wrong;
  await clearFailures(keys);
  return { user } as const;
}
