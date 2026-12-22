// Browser returns here from Razorpay (form POST with razorpay_* fields), PayGlocal (x-gl-token)
// or the sandbox payment page.
import { NextResponse } from "next/server";
import { readForm } from "@/lib/http-body";
import { allowAddress } from "@/lib/rate-limit";
import { publicOrigin } from "@/lib/site/url";
import { gateway, paymentMode, RejectedCallback } from "@/lib/payments";
import { mockGateway } from "@/lib/payments/mock";
import { handlePaymentResult } from "@/lib/booking/service";

export async function POST(req: Request) {
  const base = publicOrigin(() => new URL(req.url).origin);
  try {
    // Each callback can mean a call to the gateway.
    if (!(await allowAddress("pay-callback", 30, 60_000))) return new NextResponse("Too many requests", { status: 429 });
    const form = await readForm(req, 64 * 1024);
    const isSandbox = form.get("sandbox") === "1";
    // Sandbox results only count while the site is in sandbox mode, never next to a live gateway.
    if (isSandbox && paymentMode() !== "MOCK") throw new RejectedCallback("Sandbox payments are switched off");
    const result = await (isSandbox ? mockGateway : gateway()).verifyCallback(form);
    const { bookingId } = await handlePaymentResult(result);
    return NextResponse.redirect(new URL(`/booking/${bookingId}`, base), 303);
  } catch (e) {
    console.error("payment callback failed", e);
    return NextResponse.redirect(new URL(`/?payment=error`, base), 303);
  }
}
