import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { User } from "@prisma/client";
import { alertDesk } from "@/lib/alerts";
import { emailEnabled, mailLayout, sendMail } from "@/lib/email";
import { allow, hasRoom } from "@/lib/rate-limit";
import { deriveKey } from "@/lib/secret";

const HOUR = 3600_000;
const MAILS_PER_HOUR = 10;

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

/**
 * What happened to the code: "sent" by email; "earlier" (no more emails this hour, but one with this same
 * code went out); "limit" (no more emails this hour, and none had this code); "failed"; or "off" (no email here).
 */
export type SetupMail = "sent" | "earlier" | "limit" | "failed" | "off";

/** Sends the code. The same setup always has the same code, so sending it again keeps earlier emails good. */
export async function sendSetupCode(u: Pending): Promise<SetupMail> {
  const code = setupCode(u).replace(/(.{4})/, "$1-");
  const mailed = `setup-mailed:${u.id}:${code}`;
  // Also logged when it is emailed: the admin address may not have a mailbox.
  console.log(`[admin-setup] Setup code for ${u.email}: ${code}`);
  if (!emailEnabled()) return "off";
  if (!allow(`setup-mail:${u.id}`, MAILS_PER_HOUR, HOUR)) {
    console.warn(`[setup-mail] Not emailed: ${MAILS_PER_HOUR} setup emails already went to ${u.email} in the last hour.`);
    return hasRoom(mailed, 1, HOUR) ? "limit" : "earlier";
  }
  try {
    const { html, text } = mailLayout("Your admin setup code", [`Hi ${u.name.split(" ")[0] || "there"},`, `Someone signed in to the MaxTravel admin panel with your password and is setting up an authenticator app. If that is you, enter this setup code: ${code}`, "If it isn't you, don't share the code, and change your password now."]);
    if ((await sendMail(u.email, "Your MaxTravel admin setup code", html, text)).sent) {
      allow(mailed, 1, HOUR);
      return "sent";
    }
  } catch (e) {
    console.error("[setup-mail] send failed:", (e as Error).message);
  }
  return "failed";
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
