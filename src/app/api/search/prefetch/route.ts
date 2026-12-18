import { NextResponse, type NextRequest } from "next/server";
import { parseFlightSearch, parseHotelSearch } from "@/lib/search-params";
import { warmFlights } from "@/lib/search/flights";
import { warmHotelDetail, warmHotels } from "@/lib/search/hotels";

// Starts a supplier search in the background while the shopper is still on the form (or hovering a
// hotel), so the results page joins a call that is already running or finds it cached. Nothing is
// returned to the browser except whether the search started.
//
// Each prefetch is a real supplier call, so it is limited per visitor and overall to keep the
// look-to-book ratio sensible. Set SEARCH_PREFETCH=off to turn it off.

const WINDOW = 60_000;
const PER_CLIENT = Number(process.env.SEARCH_PREFETCH_PER_MIN) || 6;
const GLOBAL = Number(process.env.SEARCH_PREFETCH_GLOBAL_PER_MIN) || 120;

const g = globalThis as unknown as { __mtPrefetch?: { clients: Map<string, number[]>; all: number[] } };
const L = (g.__mtPrefetch ??= { clients: new Map(), all: [] });

function allow(client: string) {
  const now = Date.now();
  L.all = L.all.filter((t: number) => now - t < WINDOW);
  const mine = (L.clients.get(client) ?? []).filter((t: number) => now - t < WINDOW);
  if (mine.length >= PER_CLIENT || L.all.length >= GLOBAL) return false;
  mine.push(now);
  L.all.push(now);
  L.clients.set(client, mine);
  if (L.clients.size > 5000) L.clients.clear();
  return true;
}

export async function POST(req: NextRequest) {
  if (process.env.SEARCH_PREFETCH === "off") return NextResponse.json({ ok: false, reason: "off" });
  let body: { kind?: string; q?: string; id?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  const sp = new URLSearchParams(String(body.q ?? "").slice(0, 600));
  const client = req.cookies.get("mt_vid")?.value || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "anon";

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
  if (!allow(client)) return NextResponse.json({ ok: false, reason: "limit" }, { status: 429 });
  return NextResponse.json({ ok: true, state: await run() });
}
