import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { canAccessBooking } from "@/app/actions/booking";
import { flights, isReturnSeg, type FareRules } from "@/lib/providers";
import type { Itinerary } from "@/lib/booking/types";
import { safeJson } from "@/lib/format";

// The airline's cancellation and change rules for the fare on a checkout, fetched when the shopper
// opens them. Kept for 30 minutes per booking so reopening doesn't call the supplier again.

const TTL = 30 * 60_000;
const g = globalThis as unknown as { __mtFareRules?: Map<string, { at: number; v: FareRules }> };
const CACHE = (g.__mtFareRules ??= new Map());

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("booking") ?? "";
  const b = await db.booking.findUnique({ where: { id } });
  if (!b || b.product !== "FLIGHT" || !(await canAccessBooking(b))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const hit = CACHE.get(b.id);
  if (hit && Date.now() - hit.at < TTL) return NextResponse.json(hit.v);
  const it = safeJson<Itinerary | null>(b.itinerary, null);
  if (it?.kind !== "FLIGHT") return NextResponse.json({ error: "Not found" }, { status: 404 });
  const p = flights();
  if (!p.fareRules) return NextResponse.json({ routes: [], note: "Fees follow the airline's fare conditions." } satisfies FareRules);
  try {
    const route = `${it.option.segments[0]?.from ?? ""}-${it.option.segments.filter((s) => !isReturnSeg(s)).at(-1)?.to ?? ""}`;
    const v = await p.fareRules(it.priceIds[0] ?? it.fare.id, { reviewRef: b.supplierRef ?? undefined, fare: it.fare, route });
    CACHE.set(b.id, { at: Date.now(), v });
    if (CACHE.size > 2000) CACHE.delete(CACHE.keys().next().value as string);
    return NextResponse.json(v);
  } catch (e) {
    console.warn("[fare-rules]", (e as Error).message);
    return NextResponse.json({ routes: [], note: "We couldn't load the airline's rules just now. They're shown on your e-ticket after booking." } satisfies FareRules);
  }
}
