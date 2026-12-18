import "server-only";
import { db } from "@/lib/db";
import { gateway, gatewayFor } from "@/lib/payments";
import { alertDesk } from "@/lib/alerts";
import { money } from "@/lib/format";

export interface RefundOutcome {
  /** Money the gateway, wallet or credit line accepted. */
  refunded: number;
  /** Money that still has to go back because a refund was rejected or failed. */
  failed: number;
  errors: string[];
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Sends money back to wherever it came from (gateway, company wallet or credit line), up to `amount`
 * (default: everything not yet refunded). Each payment records what was refunded; a payment is marked
 * REFUNDED only once all of it is back, and only after the gateway accepted the refund. A rejected
 * refund is kept on the payment (refundError) and the desk is alerted, so nobody assumes it went through.
 */
export async function refundMoney(bookingId: string, note: string, amount?: number): Promise<RefundOutcome> {
  const b = await db.booking.findUnique({ where: { id: bookingId }, include: { payments: true, company: true } });
  const out: RefundOutcome = { refunded: 0, failed: 0, errors: [] };
  if (!b) return out;
  let left = amount === undefined ? Infinity : round2(Math.max(0, amount));
  for (const p of b.payments.filter((x) => x.status === "SUCCESS")) {
    if (left <= 0) break;
    const room = round2(p.amount - p.refunded);
    const amt = round2(Math.min(room, left));
    if (amt <= 0) continue;
    let ok = false;
    let err = "";
    try {
      if (p.provider === "WALLET" && b.company) {
        const c = await db.company.update({ where: { id: b.company.id }, data: { walletBalance: { increment: amt } } });
        await db.walletTxn.create({ data: { companyId: c.id, type: "REFUND", amount: amt, balanceAfter: c.walletBalance, bookingId: b.id, note } });
        ok = true;
      } else if (p.provider === "CREDIT" && b.company) {
        await db.company.update({ where: { id: b.company.id }, data: { creditUsed: { decrement: amt } } });
        ok = true;
      } else if (p.gid) {
        // Always send the exact amount: a "full" refund after an earlier partial one would be rejected.
        const r = await (gatewayFor(p.provider) ?? gateway()).refund(p.gid, amt);
        ok = r.ok;
        if (!ok) err = `Gateway did not accept the refund${r.raw ? `: ${JSON.stringify(r.raw).slice(0, 200)}` : ""}`;
      } else {
        err = "No gateway reference on this payment";
      }
    } catch (e) {
      err = (e as Error).message || "Refund call failed";
    }
    if (ok) {
      const refunded = round2(p.refunded + amt);
      await db.payment.update({ where: { id: p.id }, data: { refunded, refundError: null, status: refunded >= p.amount - 0.5 ? "REFUNDED" : "SUCCESS" } });
      out.refunded = round2(out.refunded + amt);
    } else {
      await db.payment.update({ where: { id: p.id }, data: { refundError: `${new Date().toISOString().slice(0, 16)} ${money(amt)}: ${err}`.slice(0, 500) } });
      out.failed = round2(out.failed + amt);
      out.errors.push(err);
    }
    left = round2(left - amt);
  }
  if (out.failed > 0) {
    await alertDesk(`refund:${b.id}`, `Refund failed for ${b.ref}`, [
      `${money(out.failed)} could not be refunded for ${b.ref} (${b.title}).`,
      `Reason: ${out.errors.join("; ")}`,
      "Refund it from the Razorpay dashboard, then use Mark refund done on the booking.",
    ], { everyMinutes: 10 });
  }
  return out;
}

/** What is still held for a booking (paid and not yet refunded). */
export function heldAmount(payments: { status: string; amount: number; refunded: number }[]) {
  return round2(payments.filter((p) => p.status === "SUCCESS").reduce((a, p) => a + p.amount - p.refunded, 0));
}
