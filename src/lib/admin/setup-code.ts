import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { User } from "@prisma/client";
import { alertDesk } from "@/lib/alerts";
import { emailEnabled, mailLayout, sendMail } from "@/lib/email";
import { allow } from "@/lib/rate-limit";
import { deriveKey } from "@/lib/secret";

// The first authenticator on an admin account needs a one-time setup code besides the password, so
// someone who only learned the password can't enrol their own phone. The code goes to the server's log, which
// only whoever runs the server can read, and to the admin's mailbox when email is on. It is worked out
// from the pending setup, so a new setup or a finished one makes it worthless.

type Pending = Pick<User, "id" | "email" | "name" | "credentialsVersion" | "totpSecret">;
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function setupCode(u: Pending) {
  const h = createHmac("sha256", deriveKey("admin-setup")).update(`${u.id}|${u.credentialsVersion}|${u.totpSecret}`).digest();
  return Array.from(h.subarray(0, 8), (b) => LETTERS[b % 32]).join("");
}

export function setupCodeOk(u: Pending, typed: string) {
  const a = Buffer.from(typed.toUpperCase().replace(/[^A-Z0-9]/g, ""));
  const b = Buffer.from(setupCode(u));
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Sends the code and returns the words for where it went. */
export async function sendSetupCode(u: Pending) {
  const code = setupCode(u).replace(/(.{4})/, "$1-");
  // Also logged when it is emailed: the admin address may not have a mailbox.
  console.log(`[admin-setup] Setup code for ${u.email}: ${code}`);
  if (emailEnabled() && allow(`setup-mail:${u.id}`, 5, 3600_000)) {
    try {
      const { html, text } = mailLayout("Your admin setup code", [`Hi ${u.name.split(" ")[0] || "there"},`, `Someone signed in to the MaxTravel admin panel with your password and is setting up an authenticator app. If that is you, enter this setup code: ${code}`, "If it isn't you, don't share the code, and change your password now."]);
      if ((await sendMail(u.email, "Your MaxTravel admin setup code", html, text)).sent) return "your email";
    } catch (e) {
      console.error("[admin-setup] send failed:", (e as Error).message);
    }
  }
  return "the server log";
}

/** Tells the admin (and the desk) that an authenticator was added, in case it wasn't them. */
export async function tellEnrolled(u: Pending) {
  const lines = [`An authenticator app was set up for the admin account ${u.email}.`, "If nobody expected this, change that password and set up two-step sign-in again."];
  try {
    const { html, text } = mailLayout("Two-step sign-in is on", lines);
    await sendMail(u.email, "Two-step sign-in was set up on your admin account", html, text);
  } catch (e) {
    console.error("[admin-setup] notice failed:", (e as Error).message);
  }
  await alertDesk(`admin-2fa:${u.id}`, "Two-step sign-in set up on an admin account", lines).catch(() => {});
}
