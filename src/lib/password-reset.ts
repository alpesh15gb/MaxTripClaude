import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth";
import { clearFailures, clientIp, lockedFor, recordFailure } from "@/lib/auth-throttle";
import { emailEnabled, mailLayout, sendMail } from "@/lib/email";
import { BRAND } from "@/lib/brand";

// Password reset by email link. The link carries a random token; only its hash is stored, it works
// once, and for 30 minutes. Asking for a link never reveals whether an account exists.

const TTL_MS = 30 * 60_000;
const hash = (t: string) => createHash("sha256").update(t).digest("hex");
const appUrl = () => (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");

export type ResetRequest = { ok: true } | { ok: false; error: string };

export async function requestPasswordReset(emailRaw: string): Promise<ResetRequest> {
  const email = emailRaw.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { ok: false, error: "Enter the email address on your account." };
  if (!emailEnabled()) return { ok: false, error: `We can't send reset emails right now. Please call us on ${BRAND.phone} and we'll help you get back in.` };
  const ip = await clientIp();
  // Each request counts towards a limit, so the form can't be used to flood an inbox.
  const keys = [`reset:${email}`, ...(ip !== "unknown" ? [`resetip:${ip}`] : [])];
  const mins = await lockedFor(keys);
  if (mins) return { ok: false, error: `You've asked for several links already. Please check your inbox, or try again in ${mins} minute${mins === 1 ? "" : "s"}.` };
  await recordFailure(keys);

  const user = await db.user.findUnique({ where: { email } });
  if (!user || !user.active) return { ok: true };
  const token = randomBytes(32).toString("base64url");
  await db.passwordReset.deleteMany({ where: { userId: user.id, usedAt: null } });
  await db.passwordReset.create({ data: { tokenHash: hash(token), userId: user.id, expiresAt: new Date(Date.now() + TTL_MS) } });
  const link = `${appUrl()}/reset-password?token=${token}`;
  const { html, text } = mailLayout(
    "Reset your password",
    [`Hi ${user.name.split(" ")[0] || "there"},`, "We got a request to reset the password for your MaxTravel account. The link below works once, for the next 30 minutes.", "If you didn't ask for this, you can ignore this email. Your password won't change."],
    { label: "Choose a new password", href: link },
    `Need help? Write to ${BRAND.email} or call ${BRAND.phone}.`,
  );
  try {
    await sendMail(user.email, "Reset your MaxTravel password", html, text);
  } catch (e) {
    console.error("[password-reset] send failed:", (e as Error).message);
    return { ok: false, error: "We couldn't send the email just now. Please try again in a few minutes." };
  }
  return { ok: true };
}

/** The reset row for a token, if it can still be used. */
export async function findReset(token: string) {
  if (!token || token.length < 20) return null;
  const r = await db.passwordReset.findUnique({ where: { tokenHash: hash(token) } });
  if (!r || r.usedAt || r.expiresAt.getTime() < Date.now()) return null;
  return r;
}

export async function resetPassword(token: string, password: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (password.length < 8) return { ok: false, error: "Use at least 8 characters for your password." };
  const r = await findReset(token);
  if (!r) return { ok: false, error: "This link has expired or was already used. Please ask for a new one." };
  const user = await db.user.findUnique({ where: { id: r.userId } });
  if (!user || !user.active) return { ok: false, error: "This link has expired or was already used. Please ask for a new one." };
  const used = await db.passwordReset.updateMany({ where: { tokenHash: r.tokenHash, usedAt: null }, data: { usedAt: new Date() } });
  if (!used.count) return { ok: false, error: "This link was already used. Please ask for a new one." };
  await db.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(password), credentialsVersion: { increment: 1 } } }); // also signs out every device
  await db.passwordReset.deleteMany({ where: { userId: user.id, usedAt: null } });
  await clearFailures([`email:${user.email}`]);
  return { ok: true };
}
