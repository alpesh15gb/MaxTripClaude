import { NextResponse, type NextRequest } from "next/server";
import { cabs } from "@/lib/providers";
import { currentVisitor, takePlaceLookup } from "@/lib/search/limit";

// Address autocomplete for the cab search form. Proxies TripJack's place search in live mode so the
// API key never reaches the browser; the sandbox answers from the built-in airport and city list.
const recent = new Map<string, { at: number; body: unknown }>();

export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 80);
  if (q.length < 2) return NextResponse.json({ places: [] });
  const key = q.toLowerCase();
  const hit = recent.get(key);
  if (hit && Date.now() - hit.at < 10 * 60_000) return NextResponse.json(hit.body);
  // Each miss is a paid supplier call. Guests can shop, so this is limited rather than behind a sign-in.
  if (!takePlaceLookup(await currentVisitor())) return NextResponse.json({ places: [] }, { status: 429 });
  try {
    const p = cabs();
    const places = p.places ? await p.places(q) : [];
    const body = { places: places.slice(0, 8) };
    if (recent.size > 500) recent.clear();
    recent.set(key, { at: Date.now(), body });
    return NextResponse.json(body);
  } catch {
    return NextResponse.json({ places: [] }, { status: 200 });
  }
}
