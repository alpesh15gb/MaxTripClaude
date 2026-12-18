// Browser returns here from Razorpay (form POST with razorpay_* fields), PayGlocal (x-gl-token)
// or the sandbox payment page.
import { NextResponse } from "next/server";
import { gateway } from "@/lib/payments";
import { mockGateway } from "@/lib/payments/mock";
import { handlePaymentResult } from "@/lib/booking/service";
import { db } from "@/lib/db";

export async function POST(req: Request) {
  const form = await req.formData();
  const base = new URL(req.url);
  try {
    const isSandbox = form.get("sandbox") === "1";
    const result = await (isSandbox ? mockGateway : gateway()).verifyCallback(form);
    const pay = await db.payment.findUnique({ where: { merchantTxnId: result.merchantTxnId } });
    if (isSandbox && pay && pay.provider !== "MOCK") throw new Error("Sandbox token used for a live payment");
    const { bookingId } = await handlePaymentResult(result);
    return NextResponse.redirect(new URL(`/booking/${bookingId}`, base), 303);
  } catch (e) {
    console.error("payment callback failed", e);
    return NextResponse.redirect(new URL(`/?payment=error`, base), 303);
  }
}
