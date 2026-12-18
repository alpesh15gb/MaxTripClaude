// Server-to-server payment notifications.
// Razorpay: JSON signed with X-Razorpay-Signature over the raw body (set the webhook secret in
// RAZORPAY_WEBHOOK_SECRET and point the webhook at /api/payments/webhook, events payment.captured,
// payment.failed and order.paid). PayGlocal: the same signed token as its browser callback.
import { NextResponse } from "next/server";
import { gateway } from "@/lib/payments";
import { handlePaymentResult } from "@/lib/booking/service";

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
    const ct = req.headers.get("content-type") ?? "";
    let form: FormData;
    if (ct.includes("application/json")) {
      const body = (await req.json()) as Record<string, string>;
      form = new FormData();
      form.set("x-gl-token", body["x-gl-token"] ?? body.token ?? req.headers.get("x-gl-token") ?? "");
    } else {
      form = await req.formData();
    }
    const result = await g.verifyCallback(form);
    await handlePaymentResult(result);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("payment webhook failed", (e as Error).message);
    // 200 so the gateway does not hammer retries for payloads we can never accept
    return NextResponse.json({ ok: false }, { status: 200 });
  }
}
