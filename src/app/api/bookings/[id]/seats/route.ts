import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { canAccessBooking } from "@/app/actions/booking";
import { seatMapsFor } from "@/lib/booking/seats";
import type { Itinerary } from "@/lib/booking/types";
import { safeJson } from "@/lib/format";

// Seat maps for a flight booking at checkout. Only the booking's own shopper (or staff) can read them.
// The answer is kept for a few minutes per booking, so the airline isn't asked again on every open.
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = await db.booking.findUnique({ where: { id } });
  if (!b || !(await canAccessBooking(b))) return NextResponse.json({ error: "Booking not found." }, { status: 404 });
  const it = safeJson<Itinerary | null>(b.itinerary, null);
  if (it?.kind !== "FLIGHT" || !it.seatSelection || !b.supplierRef) return NextResponse.json({ maps: [] });
  if (!["DRAFT", "PAYMENT_FAILED", "PENDING_PAYMENT"].includes(b.status)) return NextResponse.json({ maps: [] });
  try {
    const maps = await seatMapsFor(b.supplierRef, it.option);
    return NextResponse.json({ maps }, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ maps: [], error: "The airline's seat map isn't available right now. You'll get a free seat at check-in." });
  }
}
