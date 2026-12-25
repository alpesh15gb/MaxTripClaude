"use server";
import { redirect } from "next/navigation";
import { adminTwoStepOn, createSession, endTwoStep, ownsSetup, readTwoStep, signInWithPassword, startTwoStep } from "@/lib/auth";
import { db } from "@/lib/db";
import { adminNext } from "@/lib/admin/next";
import { newTotpSecret, openSecret, otpauthUri, sealSecret, totpStep } from "@/lib/totp";
import { sendSetupCode, setupCodeOk, tellEnrolled, type SetupMail } from "@/lib/admin/setup-code";
import { qrImage } from "@/lib/admin/qr";
import { allow } from "@/lib/rate-limit";
import { temporaryPassword } from "@/lib/accounts";
import { clearFailures, lockedFor, lockMessage, reserveAttempt } from "@/lib/auth-throttle";

export type LoginState =
  | { error?: string; email?: string; step?: undefined }
  | { step: "code"; error?: string; next?: string }
  | { step: "setup"; secret: string; uri: string; qr: string; account: string; /** What happened to the emailed setup code. */ mail: SetupMail; /** Counts "send again", so the page can say it happened. */ resent?: number; error?: string; next?: string }
  | null;

export async function adminLoginAction(_prev: LoginState, fd: FormData): Promise<LoginState> {
  const email = String(fd.get("email") ?? "").trim();
  const password = String(fd.get("password") ?? "");
  const next = String(fd.get("next") ?? "");
  if (!email || !password) return { error: "Enter your email and password.", email };
  const r = await signInWithPassword(email, password);
  if (!r.user) return { error: r.error ?? "That email and password don't match an account.", email };
  const user = r.user;
  if (user.role !== "ADMIN") return { error: "This account doesn't have admin access. Use the customer or corporate sign-in instead.", email };
  const temp = await temporaryPassword(user);
  if (temp) return "error" in temp ? { error: temp.error, email } : redirect(temp.path);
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
  // First admin sign-in since two-step was switched on: set it up now. The password alone isn't enough to
  // choose the authenticator, so a one-time setup code goes to the admin's mailbox or the server's log.
  // Signing in again in the same browser carries on with the same setup, so the key already added to the
  // authenticator and the codes already emailed keep working. Any other browser starts a new one: whoever
  // else knows the password must not see a key that the owner may be about to confirm.
  let sealed = user.totpSecret ?? "";
  let secret = "";
  if (ownsSetup(await readTwoStep(), user)) {
    try {
      secret = openSecret(sealed);
    } catch {
      // Unreadable: start a new setup below.
    }
  }
  if (!secret) {
    secret = newTotpSecret();
    sealed = sealSecret(secret);
    const set = await db.user.updateMany({ where: { id: user.id, totpEnabledAt: null }, data: { totpSecret: sealed, totpLastStep: 0 } });
    if (!set.count) return { error: "Please sign in again.", email };
  }
  const pending = { ...user, totpSecret: sealed };
  const mail = await sendSetupCode(pending);
  await startTwoStep(pending, "setup");
  const uri = otpauthUri(secret, user.email);
  return { step: "setup", secret, uri, qr: qrImage(uri), account: user.email, mail, next };
}

export async function adminCodeAction(prev: LoginState, fd: FormData): Promise<LoginState> {
  const code = String(fd.get("code") ?? "");
  const next = String(fd.get("next") ?? "");
  const resend = fd.get("intent") === "resend";
  const pending = await readTwoStep();
  if (!pending) return { error: "That took too long. Please sign in again." };
  const keys = [`code:${pending.uid}`];
  const mins = await lockedFor(keys);
  const again = (error: string): LoginState => (prev?.step === "setup" ? { ...prev, error, resent: undefined } : { step: "code", error, next });
  if (mins && !resend) return again(lockMessage(mins));
  const user = await db.user.findUnique({ where: { id: pending.uid } });
  if (!user || !user.active || user.credentialsVersion !== pending.cv || user.role !== "ADMIN" || !user.totpSecret) return { error: "Please sign in again." };
  if (pending.stage === "setup") {
    if (user.totpEnabledAt) return { error: "Two-step sign-in is already set up. Sign in again and enter the code from your authenticator app." };
    if (!ownsSetup(pending, user)) return { error: "This setup was started again in another browser or on another device, so these codes no longer work. Sign in again to continue here." };
  }
  if (resend) {
    if (pending.stage !== "setup" || prev?.step !== "setup") return { error: "Please sign in again." };
    if (!allow(`setup-again:${user.id}`, 1, 30_000)) return again("We've just sent that email. Please wait half a minute before asking again.");
    return { ...prev, error: undefined, mail: await sendSetupCode(user), resent: (prev.resent ?? 0) + 1 };
  }
  let secret = "";
  try {
    secret = openSecret(user.totpSecret);
  } catch {
    return { error: "Your two-step setup can't be read (the sign-in secret changed). Ask for ADMIN_2FA=off to be set, sign in, then set it up again." };
  }
  const over = await reserveAttempt(keys); // counted before the code is checked
  if (over) return again(lockMessage(over));
  const setup = !user.totpEnabledAt;
  if (setup && pending.stage !== "setup") return { error: "Please sign in again." };
  if (setup && !setupCodeOk(user, String(fd.get("setupCode") ?? ""))) return again("The code from the email isn't right. It has 8 letters and numbers, like ABCD-EFGH. Use the newest email.");
  const step = totpStep(secret, code);
  if (step === null) {
    return again(setup ? "The 6-digit code didn't match. If your authenticator app has an older code for this login, delete it and add the one on this page." : "That code didn't match. Use the newest 6-digit code from your authenticator app.");
  }
  // Each code works once, also when it is sent twice at the same moment. Setting up two-step ends every
  // session that was made with the password alone.
  const used = await db.user.updateMany({
    where: { id: user.id, totpSecret: user.totpSecret, credentialsVersion: user.credentialsVersion, totpLastStep: { lt: step } },
    data: { totpLastStep: step, ...(setup ? { totpEnabledAt: new Date(), credentialsVersion: { increment: 1 } } : {}) },
  });
  if (!used.count) return again("That code was already used. Wait for the next one in your authenticator app.");
  await clearFailures(keys);
  await endTwoStep();
  if (setup) await tellEnrolled(user);
  await createSession(await db.user.findUniqueOrThrow({ where: { id: user.id } }), { mfa: true });
  redirect(adminNext(next));
}
