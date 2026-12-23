import { NextResponse, type NextRequest } from "next/server";
import { parseFlightSearch } from "@/lib/flight-search-params";
import { parseHotelSearch } from "@/lib/search-params";
import { warmFlights } from "@/lib/search/flights";
import { warmHotelDetail, warmHotels } from "@/lib/search/hotels";
import { currentVisitor, takeBackground } from "@/lib/search/limit";
import { allow } from "@/lib/rate-limit";
import { readText } from "@/lib/http-body";

// Starts a supplier search in the background while the shopper is still on the form (or hovering a
// hotel), so the results page joins a call that is already running or finds it cached. Nothing is
// returned to the browser except whether the search started.
//
// Each prefetch is a real supplier call, so it is limited per visitor and overall to keep the
// look-to-book ratio sensible. Set SEARCH_PREFETCH=off to turn it off.

const WINDOW = 60_000;
const GLOBAL = Number(process.env.SEARCH_PREFETCH_GLOBAL_PER_MIN) || 120;

export async function POST(req: NextRequest) {
  if (process.env.SEARCH_PREFETCH === "off") return NextResponse.json({ ok: false, reason: "off" });
  const limited = () => NextResponse.json({ ok: false, reason: "limit" }, { status: 429 });
  // Counted per visitor and network address, before the body is read.
  if (!takeBackground(await currentVisitor())) return limited();
  let body: { kind?: string; q?: string; id?: string };
  try {
    body = JSON.parse(await readText(req, 4096)) ?? {};
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  const sp = new URLSearchParams(String(body.q ?? "").slice(0, 600));

  let run: (() => Promise<string>) | null = null;
  if (body.kind === "flight") {
    const q = parseFlightSearch(sp);
    if (q && q.from !== q.to && /^[A-Z]{3}$/.test(q.from) && /^[A-Z]{3}$/.test(q.to)) run = () => warmFlights(q);
  } else if (body.kind === "hotel") {
    const q = parseHotelSearch(sp);
    if (q) run = () => warmHotels(q);
  } else if (body.kind === "hotel-detail") {
    const q = parseHotelSearch(sp);
    const id = String(body.id ?? "").slice(0, 60);
    if (q && /^[\w-]{1,60}$/.test(id)) run = () => warmHotelDetail(id, q);
  }
  if (!run) return NextResponse.json({ ok: false }, { status: 400 });
  if (!allow("prefetch:all", GLOBAL, WINDOW)) return limited();
  return NextResponse.json({ ok: true, state: await run() });
}
