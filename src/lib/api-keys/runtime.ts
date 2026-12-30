import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { authSecret } from "@/lib/secret";
import { setPaymentsOff } from "@/lib/payments/real-money";
import { KEY_DEFS, KEY_NAMES, mask, settingKey } from "./defs";

// Keys saved in admin Settings are stored in the database, secrets encrypted (AES-256-GCM) with a key
// derived from KEYS_ENCRYPTION_KEY or AUTH_SECRET, so a copy of the database alone doesn't give them
// away. At start-up and after every save they are laid over the server's environment, so every part
// of the app that reads process.env sees them; a field left empty keeps the extra.env value.

const encKey = () => createHash("sha256").update(`apikeys:${process.env.KEYS_ENCRYPTION_KEY || authSecret()}`).digest();

export function sealKey(plain: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", encKey(), iv);
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return `enc1.${iv.toString("base64url")}.${c.getAuthTag().toString("base64url")}.${enc.toString("base64url")}`;
}

export function openKey(stored: string) {
  if (!stored.startsWith("enc1.")) return stored;
  const [, iv, tag, enc] = stored.split(".");
  const d = createDecipheriv("aes-256-gcm", encKey(), Buffer.from(iv, "base64url"));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(enc, "base64url")), d.final()]).toString("utf8");
}

type State = { base: Record<string, string | undefined>; saved: Record<string, string>; unreadable: string[]; at: number; timer?: ReturnType<typeof setInterval> };
const g = globalThis as unknown as { __mtKeys?: State };

function state(): State {
  if (!g.__mtKeys) {
    const base: Record<string, string | undefined> = {};
    for (const n of KEY_NAMES) base[n] = process.env[n];
    g.__mtKeys = { base, saved: {}, unreadable: [], at: 0 };
  }
  return g.__mtKeys;
}

/** Without these a payment can't be taken, or would be taken with the wrong settings. */
const paymentKeys = () => (process.env.PAYMENT_MODE?.trim().toLowerCase() === "phonepe" ? ["PAYMENT_MODE", "PHONEPE_CLIENT_SECRET"] : ["PAYMENT_MODE", "RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET"]);

/** The settings as they would be after saving `changes` (null = back to the server's own value). */
export function settingsWith(changes: Record<string, string | null>) {
  const env: Record<string, string | undefined> = { ...process.env };
  for (const [n, v] of Object.entries(changes)) env[n] = v ?? state().base[n];
  return env;
}

/** Reads the saved keys and lays them over the environment. Safe to call often. */
export async function applyStoredKeys() {
  const s = state();
  const rows = await db.setting.findMany({ where: { key: { in: KEY_NAMES.map(settingKey) } } });
  const saved: Record<string, string> = {};
  const unreadable: string[] = [];
  for (const r of rows) {
    const name = r.key.slice("apikey.".length);
    try {
      saved[name] = openKey(r.value);
    } catch {
      unreadable.push(name);
    }
  }
  for (const n of KEY_NAMES) {
    const v = saved[n] ?? s.base[n];
    if (v === undefined) delete process.env[n];
    else process.env[n] = v;
  }
  const needed = paymentKeys();
  const lost = unreadable.filter((n) => needed.includes(n));
  setPaymentsOff(lost.length ? `saved ${lost.join(", ")} can't be read` : undefined);
  if (lost.length && lost.join() !== s.unreadable.filter((n) => needed.includes(n)).join()) {
    console.error(`[keys] ${lost.join(", ")} saved in admin Settings can't be read with this server's KEYS_ENCRYPTION_KEY or AUTH_SECRET. Payments are off until it is entered again.`);
  }
  s.saved = saved;
  s.unreadable = unreadable;
  s.at = Date.now();
}

/** Start-up: apply once, then every minute so a change is picked up even without a save here. */
export async function startKeyOverlay() {
  await applyStoredKeys().catch((e) => {
    // The saved keys may differ from the server's own, so nothing is sold until they have been read.
    setPaymentsOff("saved API keys haven't been read yet");
    console.error("[keys] couldn't read saved API keys; payments are off until they can be read:", (e as Error).message);
  });
  const s = state();
  s.timer ??= setInterval(() => void applyStoredKeys().catch(() => {}), 60_000);
  s.timer.unref?.();
}

export type KeyStatus = { name: string; source: "saved" | "env" | "none"; display: string; unreadable: boolean };

/** What the admin page shows: where each value comes from and a masked view of it. Never the secret itself. */
export async function keyStatus(): Promise<KeyStatus[]> {
  await applyStoredKeys().catch(() => {});
  const s = state();
  return KEY_DEFS.map((d) => {
    const saved = s.saved[d.name];
    const env = s.base[d.name]?.trim();
    const v = saved ?? env ?? "";
    return {
      name: d.name,
      source: saved !== undefined ? "saved" : env ? "env" : "none",
      display: v ? (d.secret ? mask(v) : v) : "",
      unreadable: s.unreadable.includes(d.name),
    };
  });
}

/** Writes the changes together with their audit row: secrets encrypted, null removes the saved value. */
export async function saveKeys(changes: Record<string, string | null>, audit?: { actorId: string; actorEmail: string; action: string; detail: string }) {
  const secret = new Set(KEY_DEFS.filter((d) => d.secret).map((d) => d.name));
  await db.$transaction([
    ...Object.entries(changes).map(([name, v]) => {
      const key = settingKey(name);
      if (v === null) return db.setting.deleteMany({ where: { key } });
      const value = secret.has(name) ? sealKey(v) : v;
      return db.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
    }),
    ...(audit ? [db.adminAudit.create({ data: audit })] : []),
  ]);
  await applyStoredKeys();
}
