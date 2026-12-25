import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { User } from "@prisma/client";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth";
import { clearSignInLocks, clientIp, lockedFor, reserveAttempt } from "@/lib/auth-throttle";
import { afterReply } from "@/lib/after-reply";
import { emailEnabled, mailLayout, sendMail } from "@/lib/email";
import { BRAND } from "@/lib/brand";
import { indianMobile } from "@/lib/messaging";

// Links that let someone choose a password: a forgotten one, a new account, an invitation from their
// company, or the step that replaces a temporary password. The link carries a random token; only its
// hash is stored and it works once. Asking for a link never reveals whether an account exists.

export type LinkPurpose = "RESET" | "SIGNUP" | "INVITE" | "TEMP";
const MINUTE = 60_000;
const TTL_MS: Record<LinkPurpose, number> = { RESET: 30 * MINUTE, SIGNUP: 24 * 60 * MINUTE, INVITE: 7 * 24 * 60 * MINUTE, TEMP: 15 * MINUTE };
const hash = (t: string) => createHash("sha256").update(t).digest("hex");
const appUrl = () => (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * A fresh link for this account. Links of the same kind already sent stay good until they run out: emails
 * arrive late and out of order, they all went to the same mailbox, and using any one of them ends the rest.
 * A company's invitation and a personal sign-up don't cancel each other either: whoever reads the mailbox
 * picks one. Every other unused link stops working. Returns the path with the token.
 */
const STAYS: Partial<Record<LinkPurpose, string[]>> = { SIGNUP: ["SIGNUP", "INVITE"], INVITE: ["SIGNUP", "INVITE"], RESET: ["RESET"] };
export async function issuePasswordLink(userId: string, purpose: LinkPurpose, ttlMs = TTL_MS[purpose]) {
  const token = randomBytes(32).toString("base64url");
  await db.passwordReset.deleteMany({ where: { userId, usedAt: null, purpose: { notIn: STAYS[purpose] ?? [] } } });
  await db.passwordReset.create({ data: { tokenHash: hash(token), userId, purpose, expiresAt: new Date(Date.now() + ttlMs) } });
  return `/reset-password?token=${token}`;
}

const help = `Need help? Write to ${BRAND.email} or call ${BRAND.phone}.`;
const hello = (name: string) => `Hi ${name.split(" ")[0] || "there"},`;

async function deliver(to: string, subject: string, heading: string, paragraphs: string[], button?: { label: string; path: string }) {
  const { html, text } = mailLayout(heading, paragraphs, button ? { label: button.label, href: appUrl() + button.path } : undefined, help);
  const r = await sendMail(to, subject, html, text);
  if (!r.sent) throw new Error(r.reason);
}

/** Sends the forgotten-password link. `by` names the travel admin who asked for it, if one did. */
export async function sendResetLink(user: Pick<User, "id" | "email" | "name">, by?: string) {
  const path = await issuePasswordLink(user.id, "RESET", by ? 24 * 60 * MINUTE : undefined);
  await deliver(user.email, "Reset your MaxTravel password", "Reset your password", [
    hello(user.name),
    by ? `${by} asked us to send you a link to choose a new password. It works once, for the next 24 hours.` : "We got a request to reset the password for your MaxTravel account. The link below works once, for the next 30 minutes.",
    by ? "Your old password no longer works." : "If you didn't ask for this, you can ignore this email. Your password won't change.",
  ], { label: "Choose a new password", path });
}

/** Asks a new customer to confirm the address by choosing a password from the link. */
export async function sendSignupLink(user: Pick<User, "id" | "email" | "companyId">) {
  const path = await issuePasswordLink(user.id, "SIGNUP");
  await deliver(user.email, "Finish creating your MaxTravel account", "Confirm your email", [
    "Hi,",
    "Someone used this address to open a MaxTravel account. If it was you, choose a password with the link below. It works once, for the next 24 hours.",
    ...(user.companyId ? ["A company also added this address to MaxTravel Business. This link gives you a personal account instead; to join the company, use the invitation it sent you."] : []),
    "If it wasn't you, ignore this email. Without the link the account can't be used.",
  ], { label: "Choose a password", path });
}

/** Invites someone into a company, or asks the person who registered one to confirm their address. */
export async function sendCompanyLink(user: Pick<User, "id" | "email" | "name">, company: string, registered = false) {
  const path = await issuePasswordLink(user.id, "INVITE");
  await deliver(user.email, registered ? "Confirm your email for MaxTravel Business" : `${company} added you to MaxTravel Business`, registered ? "Confirm your email" : "You're invited", [
    hello(user.name),
    registered ? `You registered ${company} with MaxTravel Business. Choose your password with the link below, so we know this address is yours. Then we check your company's details.` : `${company} books its travel with MaxTravel and has added you. Choose a password with the link below to accept.`,
    "The link works once, for the next 7 days. If you weren't expecting this, ignore this email and nothing will happen.",
  ], { label: "Choose a password", path });
}

/** For a sign-up with an address that already has an account: only its owner gets to know. */
export async function sendAlreadyRegistered(user: Pick<User, "email" | "name" | "role">) {
  await deliver(user.email, "You already have a MaxTravel account", "You already have an account", [
    hello(user.name),
    "Someone, perhaps you, just tried to open a new MaxTravel account with this address. You already have one, so nothing was changed.",
    "Log in as usual. If you don't remember your password, you can choose a new one from the log in page.",
  ], { label: "Log in", path: user.role.startsWith("CORP") ? "/corporate/login" : "/login" });
}

export type ResetRequest = { ok: true } | { ok: false; error: string };

/** Counts one email to this address. Returns the minutes to wait when it has had enough of them for now, else 0. */
export const mailWait = async (email: string) => {
  const keys = [`reset:${email}`];
  return (await lockedFor(keys)) || (await reserveAttempt(keys));
};

/** Counts typed addresses, with or without an account, so showing it says nothing about who has one. */
export const tooManyLinks = (mins: number) => `You've asked for several links already. Please check your inbox and spam folder, or try again in ${mins} minute${mins === 1 ? "" : "s"}.`;

export async function requestPasswordReset(emailRaw: string): Promise<ResetRequest> {
  const email = emailRaw.trim().toLowerCase();
  if (!EMAIL.test(email)) return { ok: false, error: "Enter the email address on your account." };
  if (!emailEnabled()) return { ok: false, error: `We can't send reset emails right now. Please call us on ${BRAND.phone} and we'll help you get back in.` };
  const ip = await clientIp();
  // Counted before anything else happens, so requests sent together can't all slip under the limit.
  const keys = [`reset:${email}`, ...(ip !== "unknown" ? [`resetip:${ip}`] : [])];
  const mins = (await lockedFor(keys)) || (await reserveAttempt(keys));
  if (mins) return { ok: false, error: tooManyLinks(mins) };
  await afterReply("password-reset", async () => {
    const user = await db.user.findUnique({ where: { email }, include: { company: { select: { name: true } } } });
    if (!user || !user.active) return;
    // An account nobody has opened yet still needs its first link, not a reset.
    if (user.emailPending && !user.passwordHash) return user.company ? sendCompanyLink(user, user.company.name) : sendSignupLink(user);
    await sendResetLink(user);
  });
  return { ok: true };
}

/** The reset row for a token, if it can still be used. */
export async function findReset(token: string) {
  if (!token || token.length < 20) return null;
  const r = await db.passwordReset.findUnique({ where: { tokenHash: hash(token) } });
  if (!r || r.usedAt || r.expiresAt.getTime() < Date.now()) return null;
  return r;
}

export async function resetPassword(token: string, password: string): Promise<{ ok: true; purpose: LinkPurpose; user: User } | { ok: false; error: string }> {
  if (password.length < 8) return { ok: false, error: "Use at least 8 characters for your password." };
  if (password.length > 200) return { ok: false, error: "Use at most 200 characters for your password." };
  const gone = "This link has expired or was already used. Please ask for a new one.";
  const r = await findReset(token);
  if (!r) return { ok: false, error: gone };
  const user = await db.user.findUnique({ where: { id: r.userId } });
  if (!user || !user.active) return { ok: false, error: gone };
  const purpose = r.purpose as LinkPurpose;
  const passwordHash = await hashPassword(password);
  const mobile = indianMobile(user.phone);
  // The link proves who reads the mailbox. Whatever an earlier, unproven sign-up put on the account
  // (a mobile number, a company) doesn't stay unless this person agreed to it.
  const dropPhone = user.role === "CUSTOMER" && purpose === "RESET" && !user.phoneVerifiedAt;
  const leaveCompany = purpose === "SIGNUP" && !!user.companyId && user.emailPending;
  const done = await db.$transaction(async (tx) => {
    const used = await tx.passwordReset.updateMany({ where: { tokenHash: r.tokenHash, usedAt: null }, data: { usedAt: new Date() } });
    if (!used.count) return null;
    await tx.passwordReset.deleteMany({ where: { userId: user.id, usedAt: null } });
    if (mobile) await tx.otpCode.deleteMany({ where: { phone: mobile } });
    return tx.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        credentialsVersion: { increment: 1 }, // also signs out every device
        mustChangePassword: false,
        tempPasswordExpiresAt: null,
        ...(purpose !== "TEMP" ? { emailPending: false } : {}),
        ...(dropPhone ? { phone: null } : {}),
        ...(leaveCompany ? { role: "CUSTOMER", companyId: null, approverId: null, employeeCode: null, department: null, costCenter: null } : {}),
      },
    });
  });
  if (!done) return { ok: false, error: gone };
  await clearSignInLocks(user.email);
  return { ok: true, purpose, user: done };
}
