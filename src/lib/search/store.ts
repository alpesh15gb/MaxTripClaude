import "server-only";
// Second level of the search cache: keeps answers in the database (table SearchSnapshot), compressed,
// so a restart or a rebuild doesn't send every shopper back to a 7-second supplier wait.
// Only the cache itself reads and writes it; set SEARCH_PERSIST=off to turn it off.
import { promisify } from "node:util";
import { gunzip, gzip } from "node:zlib";
import { db } from "@/lib/db";
import { setSecondLevel, type SecondLevel } from "@/lib/search-cache";

const zip = promisify(gzip);
const unzip = promisify(gunzip);
let saves = 0;
const MAX_CHARS = 1_000_000;
const MAX_ROWS = 1500;

/** Drops what has run out, then the oldest rows above the cap, so searches can't fill the disk. */
export async function prune(maxRows = MAX_ROWS) {
  await db.searchSnapshot.deleteMany({ where: { staleUntil: { lt: new Date() } } });
  const extra = (await db.searchSnapshot.count()) - maxRows;
  if (extra <= 0) return;
  const old = await db.searchSnapshot.findMany({ orderBy: { at: "asc" }, take: Math.min(extra, 500), select: { key: true } });
  await db.searchSnapshot.deleteMany({ where: { key: { in: old.map((r) => r.key) } } });
}

export const dbSecondLevel: SecondLevel = {
  async load(key) {
    const row = await db.searchSnapshot.findUnique({ where: { key } });
    if (!row || row.staleUntil.getTime() < Date.now()) return null;
    const v = JSON.parse((await unzip(Buffer.from(row.value, "base64"))).toString("utf8"));
    return { v, at: row.at.getTime() };
  },
  async save(key, v, at, staleUntil) {
    const value = (await zip(Buffer.from(JSON.stringify(v), "utf8"))).toString("base64");
    if (value.length > MAX_CHARS || key.length > 500) return; // a reply that big isn't worth keeping
    const data = { value, at: new Date(at), staleUntil: new Date(staleUntil) };
    await db.searchSnapshot.upsert({ where: { key }, create: { key, ...data }, update: data });
    if (++saves % 20 === 0) await prune();
  },
};

const g = globalThis as unknown as { __mtSearchStore?: boolean };
/** Turns the second level on once per process (called by the search modules). */
export function useSearchStore() {
  if (g.__mtSearchStore) return;
  g.__mtSearchStore = true;
  if (process.env.SEARCH_PERSIST === "off" || process.env.NODE_ENV === "test") return;
  setSecondLevel(dbSecondLevel);
}
