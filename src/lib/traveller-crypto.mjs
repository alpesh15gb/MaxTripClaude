// Encrypts passport numbers, passport expiry dates and birth dates before they reach the database, so a
// copy of the database or a backup alone doesn't give them away (AES-256-GCM).
//
// The key comes from DATA_ENCRYPTION_KEY. Without one it is derived from AUTH_SECRET. Every value says which
// key locked it, so details locked before DATA_ENCRYPTION_KEY was set still open, and the background job
// moves them to the new key. Plain JavaScript, because scripts/traveller-data.mjs uses it without a build.
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

export const SECRET_FIELDS = ["passportNo", "passportExpiry", "dob"];
/** A booking's travellers also carry a PAN when the hotel asks for it. Saved travellers have no such column. */
export const BOOKING_SECRET_FIELDS = [...SECRET_FIELDS, "pan"];
const MARK = "enc1.";
const MIN_LENGTH = 32;

const derive = (secret, info) => Buffer.from(hkdfSync("sha256", secret, "maxtravel", info, 32));
const cache = new Map();
function keyOf(secret) {
  let k = cache.get(secret);
  if (!k) cache.set(secret, (k = { id: derive(secret, "traveller-data-id").toString("hex").slice(0, 10), key: derive(secret, "traveller-data") }));
  return k;
}

/** The keys this server can open details with. The first one locks new details. */
export function keyring(env = process.env) {
  const own = (env.DATA_ENCRYPTION_KEY ?? "").trim();
  if (own && own.length < MIN_LENGTH) throw new Error(`DATA_ENCRYPTION_KEY is only ${own.length} characters long. Use at least ${MIN_LENGTH} random characters.`);
  const secrets = [own, (env.DATA_ENCRYPTION_KEY_OLD ?? "").trim(), env.AUTH_SECRET ?? ""].filter((s) => s.length >= MIN_LENGTH);
  if (!secrets.length) throw new Error("Set DATA_ENCRYPTION_KEY (or AUTH_SECRET) so passport details can be encrypted.");
  return secrets.map(keyOf);
}

/** What every value locked with the current key starts with. */
export const currentMark = () => `${MARK}${keyring()[0].id}.`;
export const isSealed = (v) => typeof v === "string" && v.startsWith(MARK);

export function seal(field, plain) {
  if (typeof plain !== "string" || isSealed(plain)) return plain;
  const { id, key } = keyring()[0];
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  c.setAAD(Buffer.from(field));
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [MARK + id, iv.toString("base64url"), c.getAuthTag().toString("base64url"), enc.toString("base64url")].join(".");
}

/** The plain value. Throws when this server doesn't have the key, so a booking never goes out without its passport number. */
export function open(field, stored) {
  if (!isSealed(stored)) return stored;
  const [, id, iv, tag, enc] = stored.split(".");
  const k = keyring().find((x) => x.id === id);
  if (!k) throw new Error("These traveller details were encrypted with another DATA_ENCRYPTION_KEY. Put that key back to read them.");
  const d = createDecipheriv("aes-256-gcm", k.key, Buffer.from(iv, "base64url"), { authTagLength: 16 });
  d.setAAD(Buffer.from(field));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(enc, "base64url")), d.final()]).toString("utf8");
}

function eachTraveller(json, change) {
  let list;
  try {
    list = JSON.parse(json);
  } catch {
    return json;
  }
  if (!Array.isArray(list)) return json;
  for (const t of list) if (t && typeof t === "object") for (const f of BOOKING_SECRET_FIELDS) if (typeof t[f] === "string") t[f] = change(f, t[f]);
  return JSON.stringify(list);
}

/** The same for a booking's travellers, which are stored as one JSON list. Names stay readable. */
export const sealTravellers = (json) => (typeof json === "string" && json.length > 2 ? eachTraveller(json, seal) : json);
export const openTravellers = (json) => (typeof json === "string" && json.includes(`"${MARK}`) ? eachTraveller(json, open) : json);
