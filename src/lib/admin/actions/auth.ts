"use server";
import { redirect } from "next/navigation";
import { adminTwoStepOn, createSession, endTwoStep, readTwoStep, signInWithPassword, startTwoStep } from "@/lib/auth";
import { db } from "@/lib/db";
import { safeNext } from "@/lib/site/safe-next";
import { newTotpSecret, openSecret, otpauthUri, sealSecret, verifyTotp } from "@/lib/totp";
import { clearFailures, lockedFor, lockMessage, reserveAttempt } from "@/lib/auth-throttle";

export type LoginState =
  | { error?: string; email?: string; step?: undefined }
  | { step: "code"; error?: string; next?: string }
  | { step: "setup"; secret: string; uri: string; account: string; error?: string; next?: string }
  | null;

const adminNext = (raw: string) => {
  const next = safeNext(raw);
  return next && /^\/admin(?:[/?#]|$)/.test(next) && !next.startsWith("/admin/login") ? next : "/admin";
};

export async function adminLoginAction(_prev: LoginState, fd: FormData): Promise<LoginState> {
  const email = String(fd.get("email") ?? "").trim();
  const password = String(fd.get("password") ?? "");
  const next = String(fd.get("next") ?? "");
  if (!email || !password) return { error: "Enter your email and password.", email };
  const r = await signInWithPassword(email, password);
  if (!r.user) return { error: r.error ?? "That email and password don't match an account.", email };
  const user = r.user;
  if (user.role !== "ADMIN") return { error: "This account doesn't have admin access. Use the customer or corporate sign-in instead.", email };
  if (!adminTwoStepOn()) {
    // Switched off (for example after a lost phone): the old setup is cleared, so turning it back on
    // asks every admin to set it up again.
    if (user.totpSecret || user.totpEnabledAt) await db.user.update({ where: { id: user.id }, data: { totpSecret: null, totpEnabledAt: null } });
    await createSession(user);
    redirect(adminNext(next));
  }
  if (user.totpEnabledAt && user.totpSecret) {
    await startTwoStep(user, "code");
    return { step: "code", next };
  }
  // First admin sign-in since two-step was switched on: set it up now.
  const secret = newTotpSecret();
  await db.user.update({ where: { id: user.id }, data: { totpSecret: sealSecret(secret), totpEnabledAt: null } });
  await startTwoStep(user, "setup");
  return { step: "setup", secret, uri: otpauthUri(secret, user.email), account: user.email, next };
}

export async function adminCodeAction(prev: LoginState, fd: FormData): Promise<LoginState> {
  const code = String(fd.get("code") ?? "");
  const next = String(fd.get("next") ?? "");
  const pending = await readTwoStep();
  if (!pending) return { error: "That took too long. Please sign in again." };
  const keys = [`code:${pending.uid}`];
  const mins = await lockedFor(keys);
  const again = (error: string): LoginState => (prev?.step === "setup" ? { ...prev, error } : { step: "code", error, next });
  if (mins) return again(lockMessage(mins));
  const user = await db.user.findUnique({ where: { id: pending.uid } });
  if (!user || !user.active || user.credentialsVersion !== pending.cv || user.role !== "ADMIN" || !user.totpSecret) return { error: "Please sign in again." };
  let secret = "";
  try {
    secret = openSecret(user.totpSecret);
  } catch {
    return { error: "Your two-step setup can't be read (the sign-in secret changed). Ask for ADMIN_2FA=off to be set, sign in, then set it up again." };
  }
  const over = await reserveAttempt(keys); // counted before the code is checked
  if (over) return again(lockMessage(over));
  if (!verifyTotp(secret, code)) {
    return again("That code didn't match. Use the newest 6-digit code from your authenticator app.");
  }
  await clearFailures(keys);
  if (pending.stage === "setup" || !user.totpEnabledAt) await db.user.update({ where: { id: user.id }, data: { totpEnabledAt: new Date() } });
  await endTwoStep();
  await createSession(user);
  redirect(adminNext(next));
}
