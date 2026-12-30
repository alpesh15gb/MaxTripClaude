// Cleans hotel text from the supplier before customers read it. Pure, so pages, the provider and
// tests can share it.

// Words that pair with "-free" ("Smoke-free", "Barrier-free"). The supplier's feed sometimes swaps
// every "Free" for "Complimentary", which turns these into nonsense like "Smoke-Complimentary".
const FREE_SUFFIX = /\b(smoke|allergy|allergen|barrier|step|hands|gluten|lactose|dairy|nut|sugar|alcohol|duty|tax|toll|scent|fragrance|perfume|plastic|paper|cash|contact|cruelty|pet|pest|stress|hassle|worry|carbon|chemical|mosquito)[\s-]+complimentary\b/gi;

/** Undoes the supplier's "Free" to "Complimentary" swap where it doesn't belong. */
export function fixFreeWording(s: string): string {
  return s.replace(FREE_SUFFIX, (_m, w: string) => `${w}-${/^[A-Z]/.test(w) ? "Free" : "free"}`);
}

/** True for a trait that says what a hotel doesn't have ("No accessible shuttle", "Not available"). */
export function isNegativeTrait(s: string): boolean {
  return /^\s*(no|not|none|without)\b/i.test(s) || /\b(not (available|offered|provided|allowed))\b/i.test(s);
}

/** Splits amenity names into what the hotel offers and what it says it doesn't. */
export function splitAmenities(names: string[]): { offered: string[]; notOffered: string[] } {
  const offered: string[] = [];
  const notOffered: string[] = [];
  const seen = new Set<string>();
  for (const raw of names) {
    const n = fixFreeWording(cleanText(raw)).trim();
    if (!n || ODD_AMENITY.test(n)) continue;
    const k = n.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    (isNegativeTrait(n) ? notOffered : offered).push(n);
  }
  return { offered, notOffered };
}

const decode = (s: string) =>
  s
    .replace(/\\n|\\r|\\t/g, " ")
    .replace(/\\"/g, '"')
    .replace(/\\u([0-9a-f]{4})/gi, (_m, h: string) => String.fromCharCode(parseInt(h, 16)));

function stringsIn(v: unknown, out: string[]) {
  if (typeof v === "string") out.push(v);
  else if (Array.isArray(v)) for (const x of v) stringsIn(x, out);
  else if (v && typeof v === "object") for (const x of Object.values(v)) stringsIn(x, out);
}

/**
 * Plain text from a supplier field that may be a string, an object or a JSON fragment. Keeps the
 * readable values, drops keys, braces, quotes and escape sequences, and tidies the spacing.
 */
export function cleanText(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v !== "string") {
    const parts: string[] = [];
    stringsIn(v, parts);
    return parts
      .map(cleanText)
      .filter(Boolean)
      .map((t, i, a) => (i < a.length - 1 && !/[.!?:;,]$/.test(t) ? `${t}.` : t))
      .join(" ");
  }
  let s = v.trim();
  if (!s) return "";
  if (/^[{[]/.test(s)) {
    try {
      return cleanText(JSON.parse(s) as unknown);
    } catch {
      /* not whole JSON; fall through */
    }
  }
  if (/["{}]/.test(s) && /"\s*:/.test(s)) {
    // A fragment like  Free WiFi", "notes": "Fire extinguisher."}  : keep the values only.
    s = decode(s).replace(/"\s*[\w$.-]+"\s*:\s*/g, " ").replace(/[{}\[\]]/g, " ").replace(/"\s*,\s*"/g, ". ").replace(/"/g, " ");
  } else {
    s = decode(s).replace(/\s*"\s*[}\]]+\s*$/, "").replace(/^\s*[{\[]+\s*"\s*/, "");
  }
  return s
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/([,.;:])(?=[^\s\d])/g, "$1 ")
    .replace(/,\s*,+/g, ",")
    .replace(/\.\s*\.+/g, ".")
    .trim()
    .replace(/^[,.;:\s]+|[,;:\s]+$/g, "");
}

const titleWord = (w: string) => (w.length <= 2 && /^[A-Z]{2}$/.test(w) ? w : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());

/** "PANAJI" or "goa " become "Panaji" and "Goa"; mixed case is left as the supplier wrote it. */
export function tidyPlace(s: string | undefined | null): string {
  const t = cleanText(s ?? "").replace(/\s*,\s*/g, ", ").trim();
  if (!t) return "";
  if (t === t.toUpperCase() || t === t.toLowerCase()) return t.split(/(\s+|-)/).map((w) => (/\w/.test(w) ? titleWord(w) : w)).join("");
  return t;
}

/** "Calangute, Goa" for a card, without repeats ("Calangute,, Calangute") or stray spaces. */
export function placeLine(...parts: (string | undefined | null)[]): string {
  const out: string[] = [];
  for (const p of parts.flatMap((x) => (x ?? "").split(","))) {
    const t = tidyPlace(p);
    if (t && !out.some((o) => o.toLowerCase() === t.toLowerCase())) out.push(t);
  }
  return out.join(", ");
}

/**
 * The neighbourhood in a full address ("..., Baga, Goa, India" is Baga). Suppliers' addresses vary, so a
 * country, a state code or the city itself is never taken for one.
 */
export function areaOf(full: string, city: string): string {
  const c = tidyPlace(city);
  const part = tidyPlace(full.split(",").slice(-3, -2)[0]);
  return !part || /^(india|[a-z]{2}|goa|kerala|telangana|maharashtra|karnataka|tamil nadu|rajasthan|delhi|[\d\s-]+)$/i.test(part) ? c : part;
}

/** Oddities in suppliers' amenity lists that read as a mistake next to "Pool" and "Parking". */
const ODD_AMENITY = /food (and|&) water bowls|proposal|romance packages?|raised signage|number of (floors|rooms|buildings)|year built|smoke.?free property/i;

/** A room's inclusions as shown to guests: cleaned, de-duplicated, with "No ..." items marked. */
export function roomInclusions(list: unknown[] | undefined): { text: string; no: boolean }[] {
  const seen = new Set<string>();
  const out: { text: string; no: boolean }[] = [];
  for (const x of list ?? []) {
    const text = fixFreeWording(cleanText(x));
    if (!text || text.length > 180 || seen.has(text.toLowerCase())) continue;
    seen.add(text.toLowerCase());
    out.push({ text, no: isNegativeTrait(text) });
  }
  return out;
}
