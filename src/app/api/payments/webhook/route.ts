// Server-to-server payment notifications.
// Razorpay: JSON signed with X-Razorpay-Signature over the raw body (set the webhook secret in
// RAZORPAY_WEBHOOK_SECRET and point the webhook at /api/payments/webhook, events payment.captured,
// payment.failed and order.paid). PhonePe has its own address, /api/webhooks/phonepe. PayGlocal: the same signed token as its browser callback.
//
// Answers: 200 when the event was handled, was handled before, or can never be accepted (bad
// signature, unreadable, not our order), so the gateway stops sending it. 500 when a genuine event
// couldn't be processed just now (database or gateway unreachable), so the gateway sends it again.
import { NextResponse } from "next/server";
import { BodyTooLarge, readForm, readText } from "@/lib/http-body";
import { gateway, RejectedCallback } from "@/lib/payments";
import { razorpay } from "@/lib/payments/razorpay";
import { BookingError, handlePaymentResult } from "@/lib/booking/service";

const MAX_BODY = 512 * 1024;

export async function POST(req: Request) {
  try {
    // Razorpay keeps reporting on its own payments after the site has moved to another gateway.
    const g = req.headers.has("x-razorpay-signature") ? razorpay : gateway();
    if (g.verifyWebhook) {
      const raw = await readText(req, MAX_BODY);
      const result = await g.verifyWebhook(raw, req.headers);
      if (result) await handlePaymentResult(result);
      return NextResponse.json({ ok: true });
    }
    await handlePaymentResult(await g.verifyCallback(await tokenForm(req)));
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof BodyTooLarge) return NextResponse.json({ ok: false }, { status: 413 });
    const rejected = e instanceof RejectedCallback || (e instanceof BookingError && (e.code === "NOT_FOUND" || e.code === "PROVIDER"));
    console.error(`payment webhook ${rejected ? "ignored" : "failed, the gateway will retry"}:`, (e as Error).message);
    return NextResponse.json({ ok: false }, { status: rejected ? 200 : 500 });
  }
}

async function tokenForm(req: Request) {
  const ct = req.headers.get("content-type") ?? "";
  try {
    if (!ct.includes("application/json")) return await readForm(req, MAX_BODY);
    const body = JSON.parse(await readText(req, MAX_BODY)) as Record<string, string>;
    const form = new FormData();
    form.set("x-gl-token", String(body?.["x-gl-token"] ?? body?.token ?? req.headers.get("x-gl-token") ?? ""));
    return form;
  } catch (e) {
    if (e instanceof BodyTooLarge) throw e;
    throw new RejectedCallback("Unreadable webhook body");
  }
}
