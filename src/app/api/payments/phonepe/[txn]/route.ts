// The browser returns here from PhonePe's payment page. The address proves nothing, so the order is read
// from PhonePe first; a payment still on its way is followed up by the booking page.
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { allowAddress } from "@/lib/rate-limit";
import { publicOrigin } from "@/lib/site/url";
import { handlePaymentResult } from "@/lib/booking/service";
import { phonepeResult } from "@/lib/payments/phonepe";

export const dynamic = "force-dynamic";

async function back(req: Request, { params }: { params: Promise<{ txn: string }> }) {
  const base = publicOrigin(() => new URL(req.url).origin);
  const { txn } = await params;
  try {
    if (!(await allowAddress("pay-callback", 30, 60_000))) return new NextResponse("Too many requests", { status: 429 });
    const { bookingId } = await handlePaymentResult(await phonepeResult(txn));
    return NextResponse.redirect(new URL(`/booking/${bookingId}`, base), 303);
  } catch (e) {
    console.error("PhonePe return failed:", (e as Error).message);
    // They may well have paid: the booking page keeps asking, and so does the background check.
    const pay = await db.payment.findUnique({ where: { merchantTxnId: txn }, select: { bookingId: true, provider: true } }).catch(() => null);
    return NextResponse.redirect(new URL(pay?.provider === "PHONEPE" ? `/booking/${pay.bookingId}` : "/trips?payment=error", base), 303);
  }
}
export { back as GET, back as POST };
