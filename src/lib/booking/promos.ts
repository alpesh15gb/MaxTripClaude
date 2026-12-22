import "server-only";
import type { Booking, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { evaluatePromo } from "@/lib/pricing";

type Tx = Prisma.TransactionClient;
export type PromoHold = { ok: true; discount: number } | { ok: false; reason: string };

/** How long a code stays held for a payment that was started but never finished. */
const HOLD_MS = 30 * 60_000;
const DEAD = ["CANCELLED", "FAILED", "REJECTED"];

/** One key per mailbox: "me+trip@" and, at Gmail, "m.e@" all arrive in the same place. */
export function mailboxKey(email: string | null | undefined) {
  const [user, host] = (email ?? "").trim().toLowerCase().split("@");
  if (!user || !host) return null;
  const gmail = host === "gmail.com" || host === "googlemail.com";
  const box = user.split("+")[0] || user;
  return `${gmail ? box.replace(/\./g, "") : box}@${gmail ? "gmail.com" : host}`;
}
const phoneKey = (p: string | null | undefined) => {
  const d = (p ?? "").replace(/\D/g, "").slice(-10);
  return d.length === 10 ? d : null;
};

type Shopper = Pick<Booking, "userId" | "contactEmail" | "contactPhone">;
/** The same person among the recorded uses: their account, mailbox or mobile. */
function same(b: Shopper) {
  const out: Prisma.PromoRedemptionWhereInput[] = [];
  const phone = phoneKey(b.contactPhone);
  if (b.userId) out.push({ userId: b.userId });
  if (b.contactEmail) out.push({ email: { in: [b.contactEmail, mailboxKey(b.contactEmail) ?? b.contactEmail] } });
  if (phone) out.push({ phone });
  return out;
}
/** The same person among bookings. */
export function sameShopper(b: Shopper) {
  const out: Prisma.BookingWhereInput[] = [];
  const phone = phoneKey(b.contactPhone);
  if (b.userId) out.push({ userId: b.userId });
  if (b.contactEmail) out.push({ contactEmail: b.contactEmail }, { contactKey: mailboxKey(b.contactEmail) ?? b.contactEmail });
  if (phone) out.push({ contactPhone: { endsWith: phone } });
  return out;
}
/** Bookings somebody paid for: made, or paid and still being confirmed. */
export const PAID = { OR: [{ status: { in: ["CONFIRMED", "CANCELLING"] } }, { status: "PENDING_PAYMENT", payments: { some: { status: "SUCCESS" } } }] } satisfies Prisma.BookingWhereInput;

/** Every change to a code's uses starts here: the row stays locked, so uses are counted one at a time. */
const lock = (tx: Tx, code: string) => tx.promoCode.updateMany({ where: { code }, data: { usedCount: { increment: 0 } } });

async function drop(tx: Tx, code: string, where: Prisma.PromoRedemptionWhereInput) {
  const { count } = await tx.promoRedemption.deleteMany({ where: { ...where, code } });
  if (count) await tx.promoCode.updateMany({ where: { code }, data: { usedCount: { decrement: count } } });
}

/**
 * Holds one use of the booking's code while the shopper pays, or records it as used (`paid`). The
 * limits are checked here, not only when the code is typed in, so a code can't be used more often than
 * allowed by paying for several bookings at once.
 */
export async function takePromo(tx: Tx, b: Booking, opts: { paid: boolean }): Promise<PromoHold> {
  if (!b.promoCode) return { ok: true, discount: b.discount };
  const code = b.promoCode;
  await lock(tx, code);
  const mine = await tx.promoRedemption.findUnique({ where: { bookingId: b.id } });
  if (mine?.code === code && mine.state === "USED") return { ok: true, discount: b.discount };
  await drop(tx, code, { state: "RESERVED", at: { lt: new Date(Date.now() - HOLD_MS) }, bookingId: { not: b.id } });
  const promo = await tx.promoCode.findUnique({ where: { code } });
  const held = mine?.code === code;

  const who = same(b);
  const others = who.length ? await tx.promoRedemption.findMany({ where: { code, bookingId: { not: b.id }, OR: who }, orderBy: { at: "asc" } }) : [];
  // Bookings paid with the code before uses were recorded one by one, and those that are still alive.
  const paidBefore = who.length ? await tx.booking.findMany({ where: { id: { not: b.id }, AND: [PAID, { OR: sameShopper(b) }] }, select: { id: true, promoCode: true } }) : [];
  const alive = await tx.booking.findMany({ where: { id: { in: others.filter((r) => r.state === "USED").map((r) => r.bookingId) }, status: { notIn: DEAD } }, select: { id: true } });
  const uses = new Set([...alive.map((x) => x.id), ...paidBefore.filter((x) => x.promoCode === code).map((x) => x.id)]).size;

  // The same shopper's older, unpaid checkouts give up their hold to this one. If one of those is paid
  // after all, it has to pass these checks again.
  const open = others.filter((r) => r.state === "RESERVED");
  const give = promo ? open.slice(0, Math.max(0, uses + open.length + 1 - promo.perUserLimit)) : [];
  // One browser holds one use at a time, whatever contact details it types in, so unpaid checkouts
  // can't use up a code for everyone else.
  if (b.sessionId) give.push(...(await tx.promoRedemption.findMany({ where: { code, state: "RESERVED", sessionId: b.sessionId, bookingId: { not: b.id }, id: { notIn: give.map((r) => r.id) } } })));
  const usedCount = (promo?.usedCount ?? 0) - (held ? 1 : 0) - give.length;
  const res = evaluatePromo(promo && { ...promo, usedCount, ...(opts.paid && held ? { active: true, validTo: null } : {}) }, {
    product: b.product,
    channel: b.channel as "B2C" | "CORPORATE",
    amount: b.total + b.discount,
    userBookings: paidBefore.length,
    userUses: uses,
  });
  if (!res.ok) {
    if (mine) await drop(tx, mine.code, { id: mine.id });
    return res;
  }
  if (give.length) await drop(tx, code, { id: { in: give.map((r) => r.id) } });
  const data = { state: opts.paid ? "USED" : "RESERVED", at: new Date(), userId: b.userId, email: mailboxKey(b.contactEmail), phone: phoneKey(b.contactPhone), sessionId: b.sessionId };
  if (held) await tx.promoRedemption.update({ where: { id: mine.id }, data });
  else {
    if (mine) await drop(tx, mine.code, { id: mine.id });
    await tx.promoRedemption.create({ data: { ...data, code, bookingId: b.id } });
    await tx.promoCode.update({ where: { code }, data: { usedCount: { increment: 1 } } });
  }
  return { ok: true, discount: res.discount };
}

/** Gives back a booking's use of its code: the payment failed, or the trip was never booked. */
export async function releasePromo(bookingId: string) {
  const r = await db.promoRedemption.findUnique({ where: { bookingId } });
  if (!r) return;
  await db.$transaction(async (tx) => {
    await lock(tx, r.code);
    await drop(tx, r.code, { id: r.id });
  });
}
