import "server-only";
import { db } from "@/lib/db";
import { getSettings } from "@/lib/pricing";
import { RETENTION_KEYS, retentionDays } from "@/lib/legal/retention-days";

// Deletes personal details once they have served their purpose. Both limits are set in admin Settings >
// Company and legal details, and nothing is deleted until they are: how long to keep records is the owner's call.

const DAY = 86400_000;
const UNPAID = ["DRAFT", "PAYMENT_FAILED", "PENDING_PAYMENT", "FAILED", "REJECTED"];
const BATCH = 200;

/** Removes passport details, PANs and birth dates from bookings whose trip ended (or that were never paid for) this many days ago. */
export async function clearTravellerIds(days: number, now = Date.now()) {
  const old = new Date(now - days * DAY);
  const rows = await db.booking.findMany({
    where: {
      status: { not: "CANCELLING" },
      AND: [
        { OR: [{ travellers: { contains: '"passportNo"' } }, { travellers: { contains: '"passportExpiry"' } }, { travellers: { contains: '"dob"' } }, { travellers: { contains: '"pan"' } }] },
        { OR: [{ endDate: { lt: old } }, { endDate: null, travelDate: { lt: old } }, { status: { in: UNPAID }, updatedAt: { lt: old } }] },
      ],
    },
    select: { id: true },
    take: BATCH,
  });
  let cleared = 0;
  for (const { id } of rows) {
    const b = await db.booking.findUnique({ where: { id } });
    if (!b) continue;
    let list: unknown;
    try {
      list = JSON.parse(b.travellers);
    } catch {
      continue; // not a list, or encrypted with a key this server doesn't have
    }
    if (!Array.isArray(list)) continue;
    const travellers = JSON.stringify(list.map((t) => ({ ...t, passportNo: undefined, passportExpiry: undefined, dob: undefined, pan: undefined })));
    // Only if nobody changed the booking meanwhile, and without making it look recently changed.
    cleared += (await db.booking.updateMany({ where: { id: b.id, updatedAt: b.updatedAt }, data: { travellers, updatedAt: b.updatedAt } })).count;
  }
  return cleared;
}

/** Deletes tour and visa enquiries nobody has touched for this many days. */
export async function clearEnquiries(days: number, now = Date.now()) {
  return (await db.enquiry.deleteMany({ where: { updatedAt: { lt: new Date(now - days * DAY) } } })).count;
}

/** Deletes website chats, with everything in them, once nobody has written in them for this many days. */
export async function clearChats(days: number, now = Date.now()) {
  return (await db.chatConversation.deleteMany({ where: { lastMessageAt: { lt: new Date(now - days * DAY) } } })).count;
}

export async function applyRetention() {
  const s = await getSettings();
  const ids = retentionDays(s[RETENTION_KEYS.travellerIds]);
  const enquiries = retentionDays(s[RETENTION_KEYS.enquiries]);
  return { ids: ids ? await clearTravellerIds(ids) : 0, enquiries: enquiries ? await clearEnquiries(enquiries) : 0, chats: enquiries ? await clearChats(enquiries) : 0 };
}
