// Picks the scene for a destination and draws it as one SVG string: sky, backdrop, ground and the
// monuments, which spring up one after another and light up as the evening comes in. Movement is CSS
// (see "Destination scenes" in globals.css), so it starts with the first byte and needs no JavaScript.
import { CITY_SCENES, COUNTRY_SCENES, DRAWINGS, INDIA_REGIONS, LABELS, REGIONS, SAME_CITY, type DrawingKey } from "./catalog";
import { battlements, box, chhatri, dome, ellipse, hemi, palm, path, pine, row, tree, tri, win } from "./draw";

export interface SceneDestination {
  code: string;
  city?: string;
  country?: string; // name or ISO code
  lat?: number;
  lng?: number;
}
export interface DestinationScene {
  /** What the scene is of: the city itself, or the country or region around it. */
  level: "city" | "country" | "region";
  spec: string;
  /** Up to three real places drawn, left to right: those nearest the middle, which phones show too. */
  places: string[];
}

const THEMES = {
  //        day sky              evening sky          far        near       sun
  rose: ["#a9d3f5", "#ffe0cf", "#54408f", "#ff9f86", "#c3bfe3", "#dcb9c6", "#fff3d0"],
  gold: ["#9fd0f2", "#ffe9bf", "#4c3d86", "#ffab6b", "#d3c5cf", "#e3c49f", "#fff6d2"],
  azure: ["#7cc4f5", "#dff1fb", "#34408f", "#f79a8b", "#a9c6e6", "#b3c0dd", "#fffbe2"],
  leaf: ["#97d5ee", "#e9f6d8", "#38508a", "#ffb68a", "#a9cfc4", "#b7d0b0", "#fffbe0"],
  tropic: ["#6fd0ee", "#ffeccb", "#46409a", "#ff9c7d", "#93cfd0", "#a4d3bd", "#fff7cf"],
  alpine: ["#8cc6f2", "#eef5fc", "#3b4590", "#f3a9a0", "#a8bbdf", "#b9c8e0", "#ffffff"],
  mist: ["#a8cbe8", "#f2ecec", "#40467f", "#eea28f", "#b7c3da", "#c2bfd2", "#fff8e4"],
} as const;
const GROUNDS = {
  park: ["#8fcf8a", "#6fb573"],
  plaza: ["#ecd9c4", "#d6bfa8"],
  sand: ["#f8dfae", "#ecc98a"],
  desert: ["#f0cb8d", "#dfae68"],
  scrub: ["#f0cb8d", "#dfae68"],
  savanna: ["#e6c56c", "#cba54c"],
  snow: ["#ffffff", "#dbe6f4"],
  water: ["#6fc3e2", "#3f93c6"],
} as const;

const GROUND_Y = 222;
const SLOTS = [440, 600, 760, 222, 984];

/** Same pictures every time: the server and the browser have to draw the same thing. */
const random = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

function backdrop(kind: string, far: string, near: string, seed: number) {
  const rnd = random(seed);
  const ridge = (base: number, amp: number, step: number, color: string, sharp: boolean) => {
    let d = "M-20 0";
    for (let x = -20; x < 1220 + step; x += step) {
      const y = Math.round(base + rnd() * amp);
      d += sharp ? `L${x} ${y}L${Math.round(x + step / 2)} ${Math.round(y * 0.62)}` : `${x < 0 ? "L" : "S"}${x < 0 ? "" : `${Math.round(x - step / 2)} ${y} `}${x} ${y}`;
    }
    return path(`${d}V0Z`, color); // always ends past the right edge
  };
  const hills = ridge(56, 34, 150, far, false);
  let shapes = "";
  if (kind === "peaks") return ridge(96, 66, 118, far, true) + ridge(40, 30, 130, near, false) + Array.from({ length: 24 }, (_, i) => pine(i * 52 + rnd() * 26, 24 + rnd() * 20, "#5f8f86")).join("");
  if (kind === "hills") return ridge(78, 40, 170, far, false) + ridge(38, 28, 130, near, false);
  if (kind === "dunes") return ridge(44, 40, 230, far, false) + ridge(22, 26, 190, near, false);
  for (let x = -10; x < 1220; ) {
    const r = rnd();
    if (kind === "palms") {
      shapes += palm(x, 40 + r * 46, r > 0.5 ? 9 : -9, "#5fae92");
      x += 34 + rnd() * 52;
      continue;
    }
    const w = kind === "modern" ? 26 + rnd() * 22 : 30 + rnd() * 26;
    const h = kind === "modern" ? 44 + rnd() * 82 : 26 + rnd() * 34;
    const cx = x + w / 2;
    shapes += box(cx, 0, w, h, near);
    if (kind === "modern") {
      if (r > 0.7) shapes += box(cx, h, w * 0.5, 9, near) + box(cx, h, 1.6, 24, near);
      for (let y = 10; y < h - 8; y += 12) shapes += row(cx, Math.floor(w / 9), 8, (a) => (rnd() > 0.55 ? `<rect class="ds-w ds-far" x="${Math.round(a - 1.5)}" y="${y}" width="3" height="5"/>` : ""));
    } else {
      if (r > 0.82) shapes += dome(cx, h, w * 0.6, w * 0.6, near, "");
      else if (r > 0.62) shapes += tri(cx, h, w + 4, 15, near);
      else if (r > 0.42) shapes += chhatri(cx, h, 14, near);
      else shapes += battlements(cx, h, w, 6, near, 4);
      shapes += row(cx, 2, w * 0.4, (a) => `<rect class="ds-w ds-far" x="${Math.round(a - 2)}" y="${Math.round(h * 0.45)}" width="4" height="7" rx="1.4"/>`);
    }
    x += w + (kind === "modern" ? rnd() * 5 : rnd() * 3);
  }
  return hills + shapes;
}

function groundShapes(kind: keyof typeof GROUNDS, seed: number) {
  const rnd = random(seed + 7);
  const [a, b] = GROUNDS[kind];
  const land = `<rect x="0" y="${GROUND_Y}" width="1200" height="40" fill="url(#ds-ground)"/>`;
  const line = `<rect x="0" y="${GROUND_Y}" width="1200" height="2.5" fill="#ffffff" opacity=".45"/>`;
  let extra = "";
  if (kind === "water") {
    for (let i = 0; i < 26; i++) extra += `<rect class="ds-ripple" style="--d:${(-rnd() * 4).toFixed(1)}s" x="${Math.round(rnd() * 1180)}" y="${Math.round(GROUND_Y + 7 + rnd() * 28)}" width="${Math.round(18 + rnd() * 44)}" height="2" rx="1" fill="#ffffff"/>`;
  } else {
    for (let i = 0; i < 16; i++) extra += `<ellipse cx="${Math.round(rnd() * 1200)}" cy="${Math.round(GROUND_Y + 10 + rnd() * 24)}" rx="${Math.round(20 + rnd() * 50)}" ry="2.4" fill="${b}" opacity=".5"/>`;
  }
  return { gradient: `<linearGradient id="ds-ground" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`, svg: land + line + extra };
}

/** Trees, palms and the like at the foot of the monuments, clear of the middle on phones. */
function foreground(kind: string, back: string, seed: number) {
  const rnd = random(seed + 31);
  const spots = [30, 92, 150, 306, 340, 862, 902, 1062, 1120, 1176];
  return spots
    .map((x) => {
      const s = 34 + rnd() * 26;
      if (kind === "snow") return pine(x, s + 12, "#3f7a6c");
      if (kind === "sand" || kind === "desert") return palm(x, s + 14, rnd() > 0.5 ? 8 : -8);
      if (kind === "scrub") return ellipse(x, 3, 13, 7, "#7f9a5c") + ellipse(x + 13, 2, 9, 5, "#95ab68");
      if (kind === "savanna") return ellipse(x, 2, 20, 6, "#9aa84c");
      if (kind === "water") return ellipse(x, 1, 24, 7, "#6fb573") + (back === "palms" ? palm(x, s + 12, rnd() > 0.5 ? 8 : -8) : tree(x, s * 0.8));
      return tree(x, s, rnd() > 0.5 ? "#4f9d69" : "#6ab077");
    })
    .join("");
}

const cloud = (x: number, y: number, s: number, seconds: number) =>
  `<g class="ds-cloud" style="--t:${seconds}s"><g transform="translate(${x} ${y}) scale(${s})" fill="#ffffff" opacity=".85"><ellipse cx="0" cy="0" rx="34" ry="10"/><circle cx="-9" cy="-7" r="12"/><circle cx="9" cy="-10" r="15"/></g></g>`;
const bird = (x: number, y: number) => `<path d="M${x - 7} ${y}q4 -5 7 0q3 -5 7 0" fill="none" stroke="#4b5172" stroke-width="1.6" stroke-linecap="round"/>`;
const PLANE =
  `<path d="M-150 1.5H-16" stroke="#ffffff" stroke-width="3" stroke-linecap="round" stroke-dasharray="1 8" opacity=".9"/>` +
  `<path d="M-17 -2.6H9C16 -2.6 21 -.6 22 1.4C20 4 15 4.6 9 4.6H-13Z" fill="#fff"/><path d="M-17 -2.6L-22 -12H-16L-8 -2.6Z" fill="var(--color-accent-500)"/><path d="M4 1L-9 13H-3L11 1.6Z" fill="var(--color-brand-500)"/><path d="M4 -2.6L-3 -9H1L9 -2.6Z" fill="var(--color-brand-300)"/><path d="M12 -1H17" stroke="#4b5172" stroke-width="1.8" stroke-linecap="round"/>`;

const parseSpec = (spec: string) => {
  const [theme, ground, back, ...items] = spec.split(" ");
  // Drawings given their own place take the slot they stand on. The others fill the slots left, in order.
  const own = items.flatMap((t) => (t.includes("@") ? [Number(t.split("@")[1])] : []));
  const free = SLOTS.filter((s) => !own.some((x) => Math.abs(x - s) < 75));
  return {
    theme: theme as keyof typeof THEMES,
    ground: ground as keyof typeof GROUNDS,
    back,
    items: items.map((t) => {
      const [key, x] = t.split("@");
      return { key: key as DrawingKey, x: x ? Number(x) : free.shift()! };
    }),
  };
};

export function drawScene(spec: string): string {
  const { theme, ground, back, items } = parseSpec(spec);
  const [day1, day2, eve1, eve2, far, near, sun] = THEMES[theme];
  const seed = [...spec].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 99991, 7) + 1;
  const floor = groundShapes(ground, seed);
  const rnd = random(seed + 3);
  const stars = Array.from({ length: 34 }, () => `<circle cx="${Math.round(rnd() * 1200)}" cy="${Math.round(rnd() * 110)}" r="${(0.7 + rnd()).toFixed(1)}"/>`).join("");
  const sky = (id: string, a: string, b: string) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
  // From the middle outwards, so phones (which see the middle) get the movement first.
  const order = [...items].sort((a, b) => Math.abs(a.x - 600) - Math.abs(b.x - 600)).map((i) => i.key);
  const monuments = items
    .map(({ key, x }) => `<g transform="translate(${x} 0)"><g class="ds-rise" style="--d:${(0.15 + order.indexOf(key) * 0.28).toFixed(2)}s">${DRAWINGS[key]()}</g></g>`)
    .join("");
  const flip = (inner: string, sy = -1) => `<g transform="translate(0 ${GROUND_Y}) scale(1 ${sy})">${inner}</g>`;
  return (
    `<defs>${sky("ds-day", day1, day2)}${sky("ds-eve", eve1, eve2)}${floor.gradient}<radialGradient id="ds-glow"><stop offset="0" stop-color="${sun}"/><stop offset=".3" stop-color="${sun}" stop-opacity=".55"/><stop offset="1" stop-color="${sun}" stop-opacity="0"/></radialGradient></defs>` +
    `<rect width="1200" height="260" fill="url(#ds-day)"/><g class="ds-evening"><rect width="1200" height="260" fill="url(#ds-eve)"/><g fill="#fff">${stars}</g></g>` +
    `<g class="ds-sun"><circle cx="690" cy="74" r="82" fill="url(#ds-glow)"/><circle cx="690" cy="74" r="21" fill="${sun}"/></g>` +
    cloud(250, 60, 1, 26) + cloud(520, 38, 0.8, 34) + cloud(900, 66, 1.1, 30) + cloud(1120, 34, 0.7, 38) +
    `<g opacity=".6">${flip(backdrop(back, far, near, seed))}</g>` +
    `<g class="ds-birds">${bird(500, 70) + bird(522, 62) + bird(540, 74)}</g>` +
    `<g class="ds-plane"><g transform="translate(0 46) rotate(-3)">${PLANE}</g></g>` +
    floor.svg +
    (ground === "water" ? `<g class="ds-mirror">${flip(`<use href="#ds-all"/>`, 0.32)}</g>` : "") +
    `<rect class="ds-evening" y="${GROUND_Y}" width="1200" height="40" fill="#2a1458" opacity=".24"/>` +
    flip(foreground(ground, back, seed) + `<g id="ds-all">${monuments}</g>`)
  );
}

// Country names to ISO codes, so the airport list can hold either.
const ALIASES: Record<string, string> = { uae: "AE", usa: "US", uk: "GB", "south korea": "KR", "north korea": "KP", russia: "RU", "ivory coast": "CI", "hong kong": "HK", macau: "MO", macao: "MO", turkey: "TR", "czech republic": "CZ", burma: "MM", "cape verde": "CV", swaziland: "SZ", "east timor": "TL", "democratic republic of the congo": "CD", "republic of the congo": "CG", palestine: "PS", "the bahamas": "BS", "the gambia": "GM", vatican: "VA", "sint maarten": "SX", "saint martin": "MF", micronesia: "FM", "united states of america": "US" };
const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/&/g, "and").replace(/[’']/g, "").replace(/\bst\b\.?/g, "saint").trim();
let names: Map<string, string> | undefined;
export function countryCode(country?: string): string | undefined {
  if (!country) return undefined;
  if (/^[A-Z]{2}$/.test(country)) return country;
  if (!names) {
    names = new Map(Object.entries(ALIASES));
    const en = new Intl.DisplayNames("en", { type: "region", fallback: "none" });
    for (const iso of KNOWN_COUNTRIES) {
      const name = en.of(iso);
      if (name) names.set(plain(name), iso);
    }
  }
  return names.get(plain(country));
}
const REGION_OF = new Map(Object.values(REGIONS).flatMap((r) => r.countries.split(" ").map((c) => [c, r.scene] as const)));
export const KNOWN_COUNTRIES = [...new Set([...Object.keys(COUNTRY_SCENES), ...REGION_OF.keys()])];

function indiaRegion(lat: number, lng: number): string {
  const R = INDIA_REGIONS;
  if ((lat < 14 && lng > 91) || (lat < 13 && lng < 74)) return R.islands;
  if (lng > 88) return R.northeast;
  if (lat > 32.3 || (lat > 31.4 && lng > 75.9) || (lat > 30.3 && lng > 76.9) || (lat > 29.2 && lng > 78.2 && lng < 81)) return R.himalaya;
  if (lat > 29.6) return R.punjab;
  if (lat > 24.4 && lng < 75.4) return R.desert;
  if (lat > 20 && lng < 73.6) return R.gujarat;
  if (lat < 12.8 && lng < 76.6) return R.kerala;
  if (lat < 20.5 && lng < 74.4) return R.westCoast;
  if (lat < 18.2) return R.south;
  return R.heartland;
}
/** Only for a country we can't place: a fitting scene by latitude and longitude. */
function byPosition(lat?: number, lng?: number): string {
  if (lat === undefined || lng === undefined) return REGIONS.centralEurope.scene;
  if (Math.abs(lat) > 56) return REGIONS.nordic.scene;
  if (lng < -30) return lat > 26 ? COUNTRY_SCENES.US : REGIONS.latinAmerica.scene;
  if (lng < 52 && lat < 16) return REGIONS.safari.scene;
  if (lng < 62 && lat < 34) return REGIONS.arabia.scene;
  if (lng < 45) return REGIONS.centralEurope.scene;
  if (lat > 30) return lng < 100 ? REGIONS.centralAsia.scene : REGIONS.eastAsia.scene;
  return lng > 150 ? REGIONS.tropicalIslands.scene : REGIONS.southEastAsia.scene;
}

export function sceneFor(d: SceneDestination): DestinationScene {
  const iso = countryCode(d.country);
  const city = CITY_SCENES[d.code] ?? CITY_SCENES[SAME_CITY[d.code]];
  let level: DestinationScene["level"] = "city";
  let spec = city;
  if (!spec) {
    const own = iso ? COUNTRY_SCENES[iso] : undefined;
    level = own ? "country" : "region";
    if (iso === "IN" && d.lat !== undefined && d.lng !== undefined) spec = indiaRegion(d.lat, d.lng);
    else spec = own ?? (iso ? REGION_OF.get(iso) : undefined) ?? byPosition(d.lat, d.lng);
  }
  const places = parseSpec(spec)
    .items.flatMap(({ key, x }) => (LABELS[key] ? [{ x, label: LABELS[key]! }] : []))
    .sort((a, b) => Math.abs(a.x - 600) - Math.abs(b.x - 600))
    .slice(0, 3)
    .sort((a, b) => a.x - b.x)
    .map(({ label }) => (level === "city" || !label[1] ? label[0] : `${label[0]}, ${label[1]}`));
  return { level, spec, places };
}
