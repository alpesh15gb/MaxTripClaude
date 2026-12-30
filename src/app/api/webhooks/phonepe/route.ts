// PhonePe's notifications: checkout.order.completed, checkout.order.failed, pg.refund.completed and
// pg.refund.failed. Set up in the PhonePe Business Dashboard with the SHA option and the same username and
// password as PHONEPE_WEBHOOK_USERNAME and PHONEPE_WEBHOOK_PASSWORD.
//
// The body only says which order or refund to look up; PhonePe's API then says what really happened.
// Answers: 401 when the username or password don't match, 200 when handled or not ours, 500 when a genuine
// one couldn't be processed just now, so that PhonePe sends it again.
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { BodyTooLarge, readText } from "@/lib/http-body";
import { RejectedCallback } from "@/lib/payments";
import { phonepeResult, phonepeWebhookOk, readPhonepeEvent, readRefund, type PhonepeEvent } from "@/lib/payments/phonepe";
import { settleGatewayRefund } from "@/lib/booking/refunds";
import { BookingError, handlePaymentResult } from "@/lib/booking/service";

/** PhonePe wants an answer within 3 to 5 seconds, and booking with an airline can take longer than that. */
const ANSWER_WITHIN_MS = 2_500;

async function handle(e: PhonepeEvent) {
  if (!e) return;
  if (e.kind === "order") {
    await handlePaymentResult(await phonepeResult(e.merchantTxnId));
    return;
  }
  // PhonePe's examples don't always include our own refund number, so any of the three ids will do.
  const by = e.merchantRefundId ? { id: e.merchantRefundId } : e.gatewayId ? { gatewayId: e.gatewayId } : e.merchantTxnId ? { payment: { merchantTxnId: e.merchantTxnId } } : null;
  if (!by) return;
  for (const r of await db.gatewayRefund.findMany({ where: { ...by, state: "PENDING" }, take: 5 })) await settleGatewayRefund(r.id, await readRefund(r.id));
}

export async function POST(req: Request) {
  if (!phonepeWebhookOk(req.headers.get("authorization"))) {
    console.error("PhonePe webhook refused: its username or password doesn't match PHONEPE_WEBHOOK_USERNAME and PHONEPE_WEBHOOK_PASSWORD");
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  let late: ReturnType<typeof setTimeout> | undefined;
  try {
    const event = readPhonepeEvent(await readText(req, 512 * 1024));
    const work = handle(event).then(
      () => 200,
      (e: Error) => {
        const ignored = e instanceof RejectedCallback || (e instanceof BookingError && (e.code === "NOT_FOUND" || e.code === "PROVIDER"));
        console.error(`PhonePe webhook ${ignored ? "ignored" : "failed"}:`, e.message);
        return ignored ? 200 : 500;
      },
    );
    // Work that takes longer carries on after the answer. If it then fails, the background check picks it up.
    const status = await Promise.race([work, new Promise<number>((done) => (late = setTimeout(() => done(200), ANSWER_WITHIN_MS)))]);
    return NextResponse.json({ ok: status === 200 }, { status });
  } catch (e) {
    if (e instanceof BodyTooLarge) return NextResponse.json({ ok: false }, { status: 413 });
    console.error("PhonePe webhook unreadable:", (e as Error).message);
    return NextResponse.json({ ok: false }, { status: e instanceof RejectedCallback ? 200 : 500 });
  } finally {
    clearTimeout(late);
  }
}
