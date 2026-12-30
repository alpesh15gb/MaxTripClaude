"use server";
import { redirect } from "next/navigation";
import { createSession, CORP_ROLES, hashPassword, signInWithPassword, type Role } from "@/lib/auth";
import { pendingCustomer, temporaryPassword, unopened } from "@/lib/accounts";
import { afterReply } from "@/lib/after-reply";
import { signupLimit } from "@/lib/auth-throttle";
import { emailEnabled } from "@/lib/email";
import { mailWait, sendAlreadyRegistered, sendSignupLink, tooManyLinks } from "@/lib/password-reset";
import { db } from "@/lib/db";
import { safeNext } from "@/lib/site/safe-next";
import { CONSENT_NEEDED, consentGiven, consentStamp } from "@/lib/legal/version";

export type AuthState = { error?: string; /** The address a link went to, if it can be used. */ sent?: string; fields?: Record<string, string> } | undefined;

export async function loginAction(_prev: AuthState, fd: FormData): Promise<AuthState> {
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const password = String(fd.get("password") ?? "");
  if (!email || !password) return { error: "Enter your email and password.", fields: { email } };
  const r = await signInWithPassword(email, password);
  if (!r.user) return { error: r.error ?? "That email and password don't match. Please try again.", fields: { email } };
  const user = r.user;
  if (user.role === "ADMIN") return { error: "Admin accounts sign in on the admin page.", fields: { email } };
  // The corporate page also checks that the company is active, so business accounts sign in there.
  if (CORP_ROLES.includes(user.role as Role)) return { error: "This is a business account. Please sign in on the corporate login page.", fields: { email } };
  const temp = await temporaryPassword(user);
  if (temp) return "error" in temp ? { error: temp.error, fields: { email } } : redirect(temp.path);
  await createSession(user);
  redirect(safeNext(fd.get("next")) ?? "/");
}

export async function signupAction(_prev: AuthState, fd: FormData): Promise<AuthState> {
  const name = String(fd.get("name") ?? "").trim().replace(/\s+/g, " ");
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const mobile = String(fd.get("mobile") ?? "").replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "");
  const password = String(fd.get("password") ?? "");
  const fields = { name, email, mobile };
  const byEmail = emailEnabled();
  if (name.length < 2 || name.length > 100) return { error: "Enter your full name.", fields };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { error: "Enter a valid email address.", fields };
  if (!/^[6-9]\d{9}$/.test(mobile)) return { error: "Enter a valid 10-digit Indian mobile number.", fields };
  if (!byEmail && (password.length < 8 || password.length > 200)) return { error: "Use at least 8 characters for your password.", fields };
  if (!consentGiven(fd)) return { error: CONSENT_NEEDED, fields };
  const limited = await signupLimit();
  if (limited) return { error: limited, fields };
  if (byEmail) {
    // Checked before anything is looked up, so the page never says "sent" when no email goes out.
    const mins = await mailWait(email);
    if (mins) return { error: tooManyLinks(mins), fields };
    // The answer is the same whether or not the address has an account. Only its mailbox learns which.
    await afterReply("signup-mail", async () => {
      const user = (await db.user.findUnique({ where: { email } })) ?? (await pendingCustomer(email, name, mobile));
      if (!user.active) return;
      await (unopened(user) ? sendSignupLink(user) : sendAlreadyRegistered(user));
    });
    return { sent: email, fields };
  }
  const exists = await db.user.findUnique({ where: { email } });
  if (exists) return { error: "An account with this email already exists. Log in instead.", fields };
  const user = await db.user.create({ data: { name, email, phone: mobile, passwordHash: await hashPassword(password), role: "CUSTOMER", emailPending: true, ...consentStamp() } });
  await createSession(user);
  redirect(safeNext(fd.get("next")) ?? "/");
}
