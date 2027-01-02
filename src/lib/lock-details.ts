import "server-only";
import type { Prisma } from "@prisma/client";
import { alertDesk } from "@/lib/alerts";
import { db } from "@/lib/db";
import { BOOKING_SECRET_FIELDS, SECRET_FIELDS, currentMark } from "@/lib/traveller-crypto.mjs";

const BATCH = 200;

/**
 * Encrypts passport details and birth dates that were stored before encryption, or with an earlier key.
 * Reading a row opens it and writing it back locks it with the current key. Runs with the background jobs,
 * so it is done minutes after an update and finds nothing afterwards.
 */
export async function lockOldDetails() {
  const mark = currentMark();
  let locked = 0;
  let unreadable = 0;

  const bookings: Prisma.BookingWhereInput = {
    OR: BOOKING_SECRET_FIELDS.map((f) => ({ AND: [{ travellers: { contains: `"${f}":"` } }, { NOT: { travellers: { contains: `"${f}":"${mark}` } } }] })),
  };
  for (let after = ""; ; ) {
    const rows = await db.booking.findMany({ where: { AND: [bookings, { id: { gt: after } }] }, select: { id: true }, orderBy: { id: "asc" }, take: BATCH });
    for (const { id } of rows) {
      try {
        // One at a time: a `select` with travellers opens them for the whole list, so one unreadable row would stop it.
        const b = await db.booking.findUniqueOrThrow({ where: { id } });
        // Only onto the version that was read, and without making the booking look recently changed.
        locked += (await db.booking.updateMany({ where: { id: b.id, updatedAt: b.updatedAt }, data: { travellers: b.travellers, updatedAt: b.updatedAt } })).count;
      } catch {
        unreadable++;
      }
    }
    if (rows.length < BATCH) break;
    after = rows[rows.length - 1].id;
  }

  const saved: Prisma.SavedTravellerWhereInput = { OR: SECRET_FIELDS.map((f) => ({ AND: [{ [f]: { not: null } }, { NOT: { [f]: { startsWith: mark } } }] })) };
  for (let after = ""; ; ) {
    const rows = await db.savedTraveller.findMany({ where: { AND: [saved, { id: { gt: after } }] }, select: { id: true }, orderBy: { id: "asc" }, take: BATCH });
    for (const { id } of rows) {
      try {
        const t = await db.savedTraveller.findUniqueOrThrow({ where: { id } });
        locked += (await db.savedTraveller.updateMany({ where: { id: t.id, updatedAt: t.updatedAt }, data: { dob: t.dob, passportNo: t.passportNo, passportExpiry: t.passportExpiry, updatedAt: t.updatedAt } })).count;
      } catch {
        unreadable++;
      }
    }
    if (rows.length < BATCH) break;
    after = rows[rows.length - 1].id;
  }

  if (unreadable) {
    await alertDesk("data-key", "Some passport details can't be read", [
      `${unreadable} bookings or saved travellers were encrypted with a different key from the one this server has now.`,
      "Put the earlier DATA_ENCRYPTION_KEY back on the server. Without it those details can't be recovered.",
    ], { everyMinutes: 24 * 60 });
  }
  return { locked, unreadable };
}
