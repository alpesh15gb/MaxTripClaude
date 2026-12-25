import "server-only";
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { authSecret } from "@/lib/secret";

// Time-based one-time codes (RFC 6238, the 6-digit codes of Google Authenticator, Microsoft
// Authenticator, Authy and 1Password) for admin sign-in. The secret is stored encrypted with a key
// derived from AUTH_SECRET, so a copy of the database alone can't produce codes.

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(buf: Buffer) {
  let bits = 0, value = 0, out = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(s: string) {
  const clean = s.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0, value = 0;
  const out: number[] = [];
  for (const c of clean) {
    value = (value << 5) | B32.indexOf(c);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export const newTotpSecret = () => base32Encode(randomBytes(20));

export function totpAt(secret: string, time = Date.now(), step = 30, digits = 6) {
  const counter = Math.floor(time / 1000 / step);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = createHmac("sha1", base32Decode(secret)).update(msg).digest();
  const o = h[h.length - 1] & 15;
  const n = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 10 ** digits).padStart(digits, "0");
}

/** Accepts the current code and the ones either side of it, for a phone clock that is a little off. */
export const verifyTotp = (secret: string, code: string, time = Date.now()) => totpStep(secret, code, time) !== null;

/** The 30-second step a code belongs to, or null. Storing the newest one used makes a code work once. */
export function totpStep(secret: string, code: string, time = Date.now()): number | null {
  const c = code.replace(/\D/g, "");
  if (c.length !== 6) return null;
  for (const d of [-1, 0, 1]) {
    const at = time + d * 30_000;
    if (timingSafeEqual(Buffer.from(totpAt(secret, at)), Buffer.from(c))) return Math.floor(at / 30_000);
  }
  return null;
}

/** Apple's Passwords app offers the saved login whose website matches the issuer, so this is the site's domain. */
const siteName = () => {
  try {
    return new URL(process.env.APP_URL || "").hostname.replace(/^www\./, "");
  } catch {
    return "MaxTravel Admin";
  }
};

export function otpauthUri(secret: string, account: string, issuer = siteName()) {
  return `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

const key = () => createHash("sha256").update(`totp:${authSecret()}`).digest();

export function sealSecret(secret: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([c.update(secret, "utf8"), c.final()]);
  return `v1.${iv.toString("base64url")}.${c.getAuthTag().toString("base64url")}.${enc.toString("base64url")}`;
}

export function openSecret(sealed: string) {
  const [v, iv, tag, enc] = sealed.split(".");
  if (v !== "v1" || !iv || !tag || !enc) throw new Error("Unreadable two-step secret");
  const d = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(enc, "base64url")), d.final()]).toString("utf8");
}
