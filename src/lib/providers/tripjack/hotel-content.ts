import type { HotelAbout, HotelPhoto } from "../types";

// Reads TripJack's hotel content: the photo list and the description, which can come as plain text,
// as HTML, or as a JSON object of sections (amenities, rooms, dining, location, attractions, headline...).

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const https = (v: unknown) => (typeof v === "string" && v.startsWith("https://") && v.length <= 2048 ? v : undefined);

// Bigger first. Named sizes and "1000px"-style keys both occur.
const SIZE: Record<string, number> = { xxl: 2000, xl: 1500, large: 1000, standard: 700, big: 700, medium: 350, small: 200, thumbnail: 70, thumb: 70 };
const sizeOf = (k: string) => SIZE[k.toLowerCase()] ?? (Number(/^(\d{2,4})px$/i.exec(k)?.[1]) || 500);

function linksOf(p: Obj): { href: string; size: number }[] {
  const out: { href: string; size: number }[] = [];
  for (const [k, v] of Object.entries(obj(p.links))) {
    const href = https(obj(v).href) ?? https(v);
    if (href) out.push({ href, size: sizeOf(k) });
  }
  const url = https(p.url);
  if (url) out.push({ href: url, size: 600 });
  return out.sort((a, b) => b.size - a.size);
}

export function hotelPhotos(images: unknown, max = 40): HotelPhoto[] {
  const list = (Array.isArray(images) ? images : []).map(obj);
  const ordered = list
    .map((p, i) => ({ p, i }))
    .sort((a, b) => Number(b.p.is_hero_image === true) - Number(a.p.is_hero_image === true) || a.i - b.i);
  const seen = new Set<string>();
  const out: HotelPhoto[] = [];
  for (const { p } of ordered) {
    const links = linksOf(p);
    if (!links.length) continue;
    const url = links[0].href;
    if (seen.has(url)) continue;
    seen.add(url);
    const thumb = [...links].reverse().find((l) => l.size >= 200)?.href ?? url;
    const caption = typeof p.caption === "string" ? p.caption.trim().slice(0, 120) || undefined : undefined;
    out.push({ url, thumb, caption });
    if (out.length >= max) break;
  }
  return out;
}

export const plainText = (s: unknown) =>
  typeof s === "string"
    ? s
        .replace(/<br\s*\/?>|<\/p>|<\/li>/gi, "\n")
        .replace(/<[^>]*>/g, " ")
        .replace(/&nbsp;/g, " ")
        .replace(/&amp;/g, "&")
        .replace(/&#39;|&apos;/g, "'")
        .replace(/&quot;/g, '"')
        .replace(/[ \t]+/g, " ")
        .replace(/\s*\n\s*/g, "\n")
        .trim()
    : "";

// Order and headings for known sections; anything else keeps its own name.
const SECTIONS: [string[], string, string][] = [
  [["overview", "snippet", "general", "description"], "overview", "About"],
  [["location", "neighborhood", "neighbourhood"], "location", "Location"],
  [["rooms", "room"], "rooms", "Rooms"],
  [["dining", "food"], "dining", "Food and drink"],
  [["amenities", "recreation", "activities"], "amenities", "Things to do here"],
  [["business_amenities", "business"], "business", "For work and events"],
  [["renovations"], "renovations", "Recent work"],
  [["spoken_languages", "languages"], "languages", "Languages spoken"],
  [["onsite_payments", "payments", "payment"], "payments", "Payment at the hotel"],
  [["national_ratings", "rating"], "ratings", "Official rating"],
];

const titleCase = (k: string) => {
  const t = k.replace(/[_-]+/g, " ").trim().toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
};

/** Splits "Miramar Beach - 0.1 km / 0.1 mi Goa Science Centre - 0.8 km / 0.5 mi ..." into places. */
export function parseAttractions(text: string) {
  const t = text.replace(/Distances are displayed.*?(kilometers?|km)\.?\s*/i, "").trim();
  const [placesPart, airportPart = ""] = t.split(/The nearest airports? (?:are|is):?/i);
  const re = /([^\n]*?\S)\s+-\s+([\d.,]+\s*km)(?:\s*\/\s*[\d.,]+\s*mi)?/gi;
  const grab = (s: string) => [...s.matchAll(re)].map((m) => ({ name: m[1].trim().replace(/^[,;:.\s]+/, ""), distance: m[2].replace(/\s+/g, " ") })).filter((x) => x.name.length <= 80);
  const attractions = grab(placesPart).slice(0, 20);
  const airports = grab(airportPart).slice(0, 4);
  const note = /The preferred airport[^.]*\([A-Z]{3}\)\.?/i.exec(airportPart)?.[0]?.trim();
  return { attractions, airports, note };
}

/** The description as sections, or null when it isn't a JSON object of sections. */
export function hotelAbout(raw: unknown): HotelAbout | null {
  if (typeof raw !== "string" || !raw.trim().startsWith("{")) return null;
  let f: Obj;
  try {
    f = obj(JSON.parse(raw));
  } catch {
    return null;
  }
  const about: HotelAbout = { sections: [], attractions: [], airports: [] };
  const used = new Set<string>();
  const entries = Object.entries(f).map(([k, v]) => [k.toLowerCase(), plainText(v)] as const).filter(([, v]) => v);
  const head = entries.find(([k]) => k === "headline")?.[1];
  if (head) about.headline = head.slice(0, 160);
  used.add("headline");
  const attr = entries.find(([k]) => k === "attractions" || k === "nearby")?.[1];
  if (attr) {
    const a = parseAttractions(attr);
    if (a.attractions.length || a.airports.length) {
      about.attractions = a.attractions;
      about.airports = a.airports;
      about.airportNote = a.note;
    } else about.sections.push({ key: "attractions", title: "Nearby", text: attr.slice(0, 1500) });
    used.add("attractions").add("nearby");
  }
  for (const [keys, key, title] of SECTIONS) {
    const hit = entries.find(([k]) => keys.includes(k) && !used.has(k));
    if (!hit) continue;
    used.add(hit[0]);
    about.sections.push({ key, title, text: hit[1].slice(0, 2000) });
  }
  for (const [k, v] of entries) if (!used.has(k)) about.sections.push({ key: k, title: titleCase(k), text: v.slice(0, 1500) });
  return about.sections.length || about.attractions.length || about.headline ? about : null;
}

/** One paragraph for places that need a short text (the overview, else the location, else the first section). */
export function aboutSummary(a: HotelAbout) {
  const pick = a.sections.find((s) => s.key === "overview") ?? a.sections.find((s) => s.key === "location") ?? a.sections[0];
  return (pick?.text ?? a.headline ?? "").replace(/\n/g, " ").slice(0, 4000);
}
