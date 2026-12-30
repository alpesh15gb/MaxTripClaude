// The "confirming your payment" page asks here before it refreshes, so a payment that goes through a little
// after the customer returns is seen within seconds. Says nothing about the payment itself.
import { NextResponse } from "next/server";
import { canAccessBooking } from "@/app/actions/booking";
import { checkWaitingPayment, getBooking } from "@/lib/booking/service";
import { allowAddress } from "@/lib/rate-limit";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await allowAddress("pay-check", 60, 60_000))) return NextResponse.json({ ok: false }, { status: 429 });
  const b = await getBooking(id);
  if (!b || !(await canAccessBooking(b))) return NextResponse.json({ ok: false }, { status: 404 });
  await checkWaitingPayment(b.id).catch((e) => console.warn(`[payments] ${b.ref}: couldn't ask the gateway:`, (e as Error).message));
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
