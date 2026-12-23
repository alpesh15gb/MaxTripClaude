import { NextResponse, type NextRequest } from "next/server";
import { parseFlightSearch } from "@/lib/flight-search-params";
import { parseHotelSearch } from "@/lib/search-params";
import { flightAnsweredAt } from "@/lib/search/flights";
import { hotelAnsweredAt } from "@/lib/search/hotels";

// Tells a results page whether newer prices than the ones it shows have arrived. Only reads the
// in-memory cache, never calls a supplier, so the page can ask every couple of seconds.
export const dynamic = "force-dynamic";

export function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const after = Number(sp.get("after")) || 0;
  const kind = sp.get("kind");
  const q = new URLSearchParams(String(sp.get("q") ?? "").slice(0, 600));
  let hit: { at: number; running: boolean } | null = null;
  if (kind === "flight") {
    const fq = parseFlightSearch(q);
    if (fq) hit = flightAnsweredAt(fq);
  } else if (kind === "hotel") {
    const hq = parseHotelSearch(q);
    if (hq) hit = hotelAnsweredAt(hq);
  } else return NextResponse.json({ ok: false }, { status: 400 });
  return NextResponse.json({ newer: !!hit && hit.at > after, running: !!hit?.running }, { headers: { "cache-control": "no-store" } });
}
