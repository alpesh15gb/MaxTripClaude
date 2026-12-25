// Server code only. (No "server-only" import: the database seed script loads this outside Next.js, and
// node:crypto already keeps it out of browser bundles.)
import { hkdfSync } from "node:crypto";

// Everything the app signs or encrypts hangs off AUTH_SECRET. There is no built-in fallback: this
// repository is public, so a default value here would let anyone sign themselves in as an admin.

const MIN_LENGTH = 32;
/** Values that have been published in this repository, so they protect nothing. */
const PUBLISHED = ["dev-secret-dev-secret-dev-secret-123", "change-me-to-a-long-random-string-at-least-32-chars"];

/** AUTH_SECRET, or an error saying what to fix. Checked once at start-up (instrumentation-node.ts). */
export function authSecret() {
  const s = process.env.AUTH_SECRET ?? "";
  if (s.length < MIN_LENGTH) throw new Error(`AUTH_SECRET is ${s ? `only ${s.length} characters long` : "not set"}. Set it to a random string of at least ${MIN_LENGTH} characters, for example the output of: openssl rand -base64 48`);
  if (process.env.NODE_ENV === "production" && PUBLISHED.includes(s)) throw new Error("AUTH_SECRET is still the example value from the repository. Set it to a random string of your own, for example the output of: openssl rand -base64 48");
  return s;
}

export type KeyUse = "session" | "two-step" | "guest-booking" | "sandbox" | "otp" | "price-ref" | "known-browser" | "admin-setup" | "two-step-setup";
const cache = new Map<string, Uint8Array>();

/** A separate key for each use, so a token made for one purpose is worthless for any other. */
export function deriveKey(use: KeyUse): Uint8Array {
  const secret = authSecret();
  const id = `${use}\n${secret}`;
  let key = cache.get(id);
  if (!key) {
    key = new Uint8Array(hkdfSync("sha256", secret, "maxtravel", use, 32));
    cache.set(id, key);
  }
  return key;
}
