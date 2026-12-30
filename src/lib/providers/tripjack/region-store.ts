// Keeps TripJack's hotel city ids in the database (table SearchSnapshot), so a restart or a new deploy
// doesn't download the whole city list again. A half-read list is kept too, with the page to go on from.
import { db } from "@/lib/db";

export interface RegionProgress {
  /** When this read of the list started. */
  at: number;
  regions: Record<string, string[]>;
  /** Page to read next. Not set once the whole list has been read. */
  cursor?: string;
  pages: number;
  done: boolean;
}

const DAY = 24 * 60 * 60_000;
/** A finished list is kept until a newer one replaces it; a half-read one is only worth going on with for a day. */
const keepUntil = (p: RegionProgress) => p.at + (p.done ? 365 : 1) * DAY;
// TripJack's test and live servers have their own ids, so each host has its own rows. The half-read list has
// a row of its own, so the finished one stays in use until the new one is complete.
const rowKey = (host: string, done: boolean) => `TJ-HOTEL-REGIONS|${done ? "DONE" : "PART"}|${host}`;

export async function loadRegionProgress(host: string, done: boolean): Promise<RegionProgress | null> {
  try {
    const row = await db.searchSnapshot.findUnique({ where: { key: rowKey(host, done) } });
    if (!row) return null;
    const p = JSON.parse(row.value) as RegionProgress;
    if (typeof p.at !== "number" || !p.regions || keepUntil(p) < Date.now()) return null;
    return p;
  } catch (e) {
    console.warn("[tripjack-hotel] saved city list couldn't be read:", (e as Error).message);
    return null;
  }
}

export async function saveRegionProgress(host: string, p: RegionProgress) {
  const until = new Date(keepUntil(p));
  // The search cache drops rows with the oldest `at` when it is full; the end date keeps this one out of that.
  const data = { value: JSON.stringify(p), at: until, staleUntil: until };
  const key = rowKey(host, p.done);
  await db.searchSnapshot
    .upsert({ where: { key }, create: { key, ...data }, update: data })
    .catch((e) => console.warn("[tripjack-hotel] city list couldn't be saved:", (e as Error).message));
}
