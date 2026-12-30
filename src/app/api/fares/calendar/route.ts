import { NextResponse, type NextRequest } from "next/server";
import { currentActor } from "@/app/actions/booking";
import { airportOf } from "@/lib/airports";
import { sellsRoute } from "@/lib/providers/mock/data";
import { CABIN_LABEL, supplierMode, type Cabin, type FlightSearch } from "@/lib/providers";
import { fareCalendar, recordFareDay } from "@/lib/search/fare-calendar";
import { currentVisitor, takeBackground } from "@/lib/search/limit";
import { searchFlights, warmFlights } from "@/lib/search/flights";

// Fare calendar for the date pickers and the results page. Reads saved fares; live mode may queue a few
// background searches for blank days (inside the daily budget), so this never makes the shopper wait
// on TripJack.
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const from = String(sp.get("from") ?? "").toUpperCase();
  const to = String(sp.get("to") ?? "").toUpperCase();
  const cabin = (String(sp.get("cabin") ?? "ECONOMY").toUpperCase() as Cabin) || "ECONOMY";
  const start = String(sp.get("start") ?? "");
  const days = Number(sp.get("days")) || 31;
  if (!airportOf(from) || !airportOf(to) || from === to || !sellsRoute(from, to) || !(cabin in CABIN_LABEL) || !/^\d{4}-\d{2}-\d{2}$/.test(start)) {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }
  const actor = await currentActor();
  // Looking at saved fares is free; filling blank days isn't, so each visitor gets a small share of it.
  const visitor = await currentVisitor();
  const fill = !takeBackground(visitor)
    ? undefined
    : supplierMode() === "MOCK"
      ? async (q: FlightSearch) => {
          const { value } = await searchFlights(q);
          await recordFareDay(q, value);
        }
      : (q: FlightSearch) => warmFlights(q);
  const out = await fareCalendar({ from, to, cabin }, start, days, { channel: actor.channel, companyId: actor.companyId, fill, visitor });
  return NextResponse.json({ days: out }, { headers: { "cache-control": "private, max-age=60" } });
}
