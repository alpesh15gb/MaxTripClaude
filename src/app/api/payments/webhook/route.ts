// Server-to-server payment notifications.
// Razorpay: JSON signed with X-Razorpay-Signature over the raw body (set the webhook secret in
// RAZORPAY_WEBHOOK_SECRET and point the webhook at /api/payments/webhook, events payment.captured,
// payment.failed and order.paid). PayGlocal: the same signed token as its browser callback.
//
// Answers: 200 when the event was handled, was handled before, or can never be accepted (bad
// signature, unreadable, not our order), so the gateway stops sending it. 500 when a genuine event
// couldn't be processed just now (database or gateway unreachable), so the gateway sends it again.
import { NextResponse } from "next/server";
import { gateway, RejectedCallback } from "@/lib/payments";
import { BookingError, handlePaymentResult } from "@/lib/booking/service";

export async function POST(req: Request) {
  try {
    const g = gateway();
    if (g.verifyWebhook) {
      const raw = await req.text();
      if (raw.length > 512 * 1024) return NextResponse.json({ ok: false }, { status: 413 });
      const result = await g.verifyWebhook(raw, req.headers);
      if (result) await handlePaymentResult(result);
      return NextResponse.json({ ok: true });
    }
    await handlePaymentResult(await g.verifyCallback(await readForm(req)));
    return NextResponse.json({ ok: true });
  } catch (e) {
    const rejected = e instanceof RejectedCallback || (e instanceof BookingError && (e.code === "NOT_FOUND" || e.code === "PROVIDER"));
    console.error(`payment webhook ${rejected ? "ignored" : "failed, the gateway will retry"}:`, (e as Error).message);
    return NextResponse.json({ ok: false }, { status: rejected ? 200 : 500 });
  }
}

async function readForm(req: Request) {
  const ct = req.headers.get("content-type") ?? "";
  try {
    if (!ct.includes("application/json")) return await req.formData();
    const body = (await req.json()) as Record<string, string>;
    const form = new FormData();
    form.set("x-gl-token", String(body?.["x-gl-token"] ?? body?.token ?? req.headers.get("x-gl-token") ?? ""));
    return form;
  } catch {
    throw new RejectedCallback("Unreadable webhook body");
  }
}
