// TripJack Hotel API v3 adapter.
// Flow: city -> TripJack region ids -> hotel ids (static mapping) -> listing (live prices)
// -> pricing (room options + reviewHash) -> review (bookingId) -> book -> booking details.
// Field names follow the v3 responses the earlier MaxTravel app handled in production.
import { areaOf, cleanText, fixFreeWording, placeLine, splitAmenities, tidyPlace } from "@/lib/hotels/text";
import { randomUUID } from "node:crypto";
import { TtlMap } from "@/lib/ttl-map";
import { hotelHost, tjh } from "./hotel-client";
import { loadRegionProgress, saveRegionProgress, type RegionProgress } from "./region-store";
import { CITIES, CITY_BY_CODE } from "../mock/data";
import type { BookRequest, BookResult, HotelDetail, HotelPenalty, HotelProvider, HotelSearch, HotelSummary, RoomOption, HotelAbout } from "../types";
import { aboutSummary, contentRooms, hotelAbout, hotelPhotos, photoKey, plainText, roomPhotos } from "./hotel-content";
import { hotelPenaltyAt } from "../penalties";
import { isUncertain, SupplierError } from "../types";
import { nightsBetween } from "@/lib/format";
import { namesOfCity } from "@/lib/city-names";

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown, max = 500): string | undefined => {
  if (typeof v !== "string") return undefined;
  const t = v.replace(/[\u0000-\u001f]/g, " ").trim();
  return t ? t.slice(0, max) : undefined;
};
const num = (v: unknown): number | undefined => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? n : undefined;
};
const NATIONALITY = "106"; // India, TripJack country id
const MIN = 60_000;

/* ---------------- small in-memory caches (one app container) ---------------- */

const g = globalThis as unknown as { __tjHotel?: ReturnType<typeof makeState> };
function makeState() {
  return {
    hids: new TtlMap<string[]>(6 * 60 * MIN, 200),
    // Photos and descriptions can be large, so this one is also limited by size.
    content: new TtlMap<Obj>(24 * 60 * MIN, 5000, 48 * 1024 * 1024),
    summary: new TtlMap<HotelSummary>(30 * MIN, 20000),
    correlation: new TtlMap<string>(14 * MIN, 20000),
    // optionId -> what review needs. TripJack's review must use the hash from the SAME pricing reply.
    options: new TtlMap<{ hid: string; reviewHash: string; correlationId: string; total: number; query: string }>(10 * MIN, 50000),
    regions: null as Record<string, string[]> | null,
    regionScan: null as Promise<Record<string, string[]>> | null,
    /** TripJack refused or failed and the scan is waiting before it goes on. */
    regionPaused: false,
    /** Cities found so far while the list is still being read. */
    regionsSoFar: null as Record<string, string[]> | null,
  };
}
const S = (g.__tjHotel ??= makeState());

/* ---------------- city -> TripJack region ids ---------------- */

const COUNTRY: Record<string, string[]> = { UAE: ["United Arab Emirates", "UAE"] };
const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
// TripJack's city list uses its own spellings.
const cityNames = (code: string) => namesOfCity(code).map(norm);
const countryNames = (country: string) => (COUNTRY[country] ?? [country]).map(norm);

/** Optional fixed ids, e.g. TRIPJACK_HOTEL_REGION_IDS={"GOA":["123"],"DEL":["456"]}. */
function configuredRegions(): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const c of CITIES) if (c.tjCityId) out[c.code] = c.tjCityId.split(",").map((s) => s.trim()).filter(Boolean);
  try {
    const env = JSON.parse(process.env.TRIPJACK_HOTEL_REGION_IDS || "{}") as Record<string, unknown>;
    for (const [k, v] of Object.entries(env)) {
      const ids = arr(v).map(String).filter((s) => /^\d{1,30}$/.test(s));
      if (ids.length) out[k.toUpperCase()] = ids;
    }
  } catch {
    console.warn("[tripjack-hotel] TRIPJACK_HOTEL_REGION_IDS is not valid JSON; ignoring it");
  }
  return out;
}

/** Only our own cities with ids that look like TripJack's. */
function savedRegions(v: unknown): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const [code, ids] of Object.entries(obj(v))) {
    const ok = arr(ids).map(String).filter((s) => /^\d{1,30}$/.test(s));
    if (CITY_BY_CODE[code] && ok.length) out[code] = ok;
  }
  return out;
}

/** Waits used while reading the city list, in ms (tests shorten them). */
export const pace = {
  /** Between two pages, so TripJack doesn't see a burst. */
  gap: 1000,
  /** After each failed try in a row ("too many requests", or TripJack is down). When they run out, the scan stops and a later search goes on from there. */
  retry: [5, 15, 30, 60, 120, 300, 300, 300].map((s) => s * 1000),
  /** Reading a new hold back until TripJack shows it. */
  holdChecks: 6,
  holdGap: 5000,
};
const sleep = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));
/** Too many requests, TripJack's server failing, a timeout or a dropped connection: worth asking again later. */
const temporary = (e: unknown) =>
  e instanceof SupplierError && (e.httpStatus === 429 || e.code === "429" || (e.httpStatus ?? 0) >= 500 || e.code === "TIMEOUT" || e.code === "NETWORK");

/**
 * Reads TripJack's whole city list once and keeps the region ids of our cities. TripJack limits how fast
 * it can be read and is sometimes down, so a failed page is asked for again after a wait, and what was read so far is saved.
 */
async function scanRegions(): Promise<Record<string, string[]>> {
  const host = hotelHost("hms");
  const saved = await loadRegionProgress(host, false);
  const kept = savedRegions(saved?.regions);
  const fresh = (): RegionProgress => ({ at: Date.now(), regions: {}, pages: 0, done: false });
  let p: RegionProgress = saved?.cursor ? { ...saved, regions: kept } : fresh();
  let resumed = !!p.cursor;

  const want = CITIES.map((c) => ({ code: c.code, names: new Set(cityNames(c.code)), countries: new Set(countryNames(c.country)) }));
  const started = Date.now();
  let failures = 0;
  S.regionsSoFar = p.regions;
  while (!p.done) {
    let res: { hotelCityRegionIds?: unknown[]; hasMore?: boolean; nextCursor?: unknown };
    try {
      // A page that keeps failing may be too heavy for TripJack, so ask for a smaller one.
      res = await tjh("hms", `/hms/v3/content/fetch-city-regionIds?limit=${failures > 1 ? 500 : 2000}${p.cursor ? `&cursor=${encodeURIComponent(p.cursor)}` : ""}`, undefined, { method: "GET", timeoutMs: 30000 });
    } catch (e) {
      if (temporary(e)) {
        if (failures === 0) await saveRegionProgress(host, p);
        if (failures >= pace.retry.length) throw e;
        const wait = pace.retry[failures++];
        console.warn(`[tripjack-hotel] city list: stopped after ${p.pages} pages (${(e as SupplierError).code}), going on in ${Math.round(wait / 1000)}s`);
        S.regionPaused = true;
        await sleep(wait);
        continue;
      }
      // The saved page may no longer exist at TripJack: start over once.
      if (resumed && e instanceof SupplierError && e.httpStatus && e.httpStatus < 500) {
        resumed = false;
        p = fresh();
        S.regionsSoFar = p.regions;
        await sleep(pace.gap);
        continue;
      }
      await saveRegionProgress(host, p);
      throw e;
    }
    failures = 0;
    resumed = false;
    S.regionPaused = false;
    for (const raw of arr(res.hotelCityRegionIds)) {
      const r = obj(raw);
      const id = r.cityRegionId != null ? String(r.cityRegionId) : "";
      if (!/^\d{1,30}$/.test(id)) continue;
      const city = norm(String(r.cityName ?? ""));
      const country = norm(String(r.countryName ?? ""));
      for (const w of want) if (w.names.has(city) && w.countries.has(country)) (p.regions[w.code] ??= []).includes(id) || p.regions[w.code].push(id);
    }
    p.pages++;
    const next = res.hasMore ? String(res.nextCursor ?? "") : "";
    if (!next || next === p.cursor || p.pages >= 1000) {
      p.cursor = undefined;
      p.done = true;
      break;
    }
    p.cursor = next;
    if (p.pages % 10 === 0) {
      console.info("[tripjack-hotel] city list:", p.pages, "pages read so far; cities found:", Object.keys(p.regions).sort().join(" ") || "none");
      await saveRegionProgress(host, p);
    }
    await sleep(pace.gap);
  }
  console.warn("[tripjack-hotel] city list read:", p.pages, "pages in", Math.round((Date.now() - started) / 1000), "s; cities matched:", Object.keys(p.regions).sort().join(" ") || "none");
  if (Object.keys(p.regions).length) await saveRegionProgress(host, p);
  return p.regions;
}

/** The saved list when there is one. An old one still works, so it is used while a new one is read. */
async function savedOrScan(): Promise<Record<string, string[]>> {
  const saved = await loadRegionProgress(hotelHost("hms"), true);
  const regions = savedRegions(saved?.regions);
  if (!saved || !Object.keys(regions).length) return scanRegions();
  if (Date.now() - saved.at > 7 * 24 * 60 * MIN) {
    scanRegions().then(
      (r) => {
        if (Object.keys(r).length) S.regions = r;
      },
      (e) => console.warn("[tripjack-hotel] city list not refreshed, the saved one stays in use:", (e as Error).message),
    );
  }
  return regions;
}

/** The whole list, read at most once at a time. */
function allRegions(): Promise<Record<string, string[]>> {
  if (S.regions) return Promise.resolve(S.regions);
  return (S.regionScan ??= savedOrScan()
    .then((r) => {
      // An empty answer isn't remembered, or no city would have hotels until the next restart.
      if (Object.keys(r).length) S.regions = r;
      return r;
    })
    .finally(() => {
      S.regionScan = null;
      S.regionPaused = false;
      S.regionsSoFar = null;
    }));
}

/** partial: the list is still being read, so the city may have more regions than these. */
async function regionIds(code: string): Promise<{ ids: string[]; partial?: boolean }> {
  const fixed = configuredRegions()[code];
  if (fixed?.length) return { ids: fixed };
  if (S.regions) return { ids: S.regions[code] ?? [] };
  // The first search reads TripJack's city list. A city that has turned up already can be searched at
  // once. For the others, don't hold the page longer than ~25s, and hardly at all while the scan
  // is waiting to ask TripJack again.
  const scan = allRegions();
  scan.catch(() => {}); // it may fail after this search has its answer
  const until = Date.now() + (S.regionPaused ? 1000 : 25000);
  do {
    const soFar = S.regionsSoFar?.[code];
    if (soFar?.length) return { ids: [...soFar], partial: true };
    const all = await Promise.race([scan, sleep(250).then(() => null)]);
    if (all) return { ids: all[code] ?? [] };
  } while (Date.now() < until);
  throw new SupplierError("Hotel search is getting ready. Please try again in a few minutes.", "WARMING");
}

async function hotelIdsFor(code: string): Promise<string[]> {
  const cached = S.hids.get(code);
  if (cached) return cached;
  const { ids: regions, partial } = await regionIds(code);
  if (!regions.length) return [];
  const read = () => tjh<{ hotels?: unknown[] }>("hms", "/hms/v3/content/fetch-hotel-mapping", { regionIds: regions.slice(0, 20), page: 0, size: 100 }, { timeoutMs: 20000 });
  const res = await read().catch(async (e) => {
    if (!temporary(e)) throw e;
    await sleep(pace.gap * 3);
    return read();
  });
  const ids = [...new Set(arr(res.hotels).map((h) => String(obj(h).tjHotelId ?? "")).filter((s) => /^\d{1,30}$/.test(s)))].slice(0, 100);
  if (ids.length && !partial) S.hids.set(code, ids);
  return ids;
}

/* ---------------- static content (names, photos, address) ---------------- */

/** The parts of TripJack's hotel content our pages use. */
const KEEP = ["name", "star_rating", "rt", "locale", "geolocation", "gl", "amenities", "property_type", "images", "rooms", "descriptions", "checkin", "checkout"];
const contentId = (h: Obj) => String(h.tjHotelId ?? h.hotelId ?? h.id ?? "");

async function content(ids: string[]): Promise<Record<string, Obj>> {
  const out: Record<string, Obj> = {};
  const missing: string[] = [];
  for (const id of ids) {
    const c = S.content.get(id);
    if (c) out[id] = c;
    else missing.push(id);
  }
  const batches: string[][] = [];
  for (let i = 0; i < missing.length; i += 25) batches.push(missing.slice(i, i + 25));
  await Promise.allSettled(
    batches.map(async (b) => {
      const res = await tjh<{ hotels?: unknown[] }>("hms", "/hms/v3/content/fetch-hotel-content", { hotelIds: b }, { timeoutMs: 8000, maxBytes: 8 * 1024 * 1024 });
      for (const raw of arr(res.hotels)) {
        const h = obj(raw);
        const id = contentId(h);
        if (!b.includes(id)) continue;
        out[id] = Object.fromEntries(KEEP.filter((k) => h[k] !== undefined).map((k) => [k, h[k]]));
        S.content.set(id, out[id]);
      }
    }),
  );
  return out;
}

function photo(h: Obj): string | undefined {
  const imgs = arr(h.images);
  const pick = imgs.map(obj).sort((a, b) => Number(b.is_hero_image === true) - Number(a.is_hero_image === true));
  for (const p of pick) {
    const links = obj(p.links);
    for (const k of ["XXL", "Standard", "Large", "Medium"]) {
      const href = str(obj(links[k]).href, 2048);
      if (href?.startsWith("https://")) return href;
    }
    const url = str(p.url, 2048);
    if (url?.startsWith("https://")) return url;
  }
  return undefined;
}

function description(h: Obj): { text: string; about?: HotelAbout } {
  const d = obj(h.descriptions);
  const raw = str(d.default, 32000);
  const about = hotelAbout(raw);
  if (about) {
    for (const s of about.sections) s.text = fixFreeWording(s.text);
    if (about.headline) about.headline = fixFreeWording(about.headline);
    return { text: fixFreeWording(aboutSummary(about)), about };
  }
  const text = plainText(raw).replace(/\n/g, " ").slice(0, 4000) || plainText(str(d.headline, 2000));
  return { text: fixFreeWording(text) };
}

/* ---------------- mapping ---------------- */

const parseTj = (s: unknown) => {
  if (s === undefined || s === null || s === "") return NaN;
  const v = String(s);
  return Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(v) ? v : `${v}+05:30`);
};

/** Human time in IST, e.g. "20 Dec, 14:00 IST". */
const istTime = (t: number) =>
  new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(t) + " IST";

/** Calendar day in IST as YYYY-MM-DD, which the site's date helpers expect. */
const istDay = (t: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(t);

/** The hotel's penalty slabs, as epoch-ms windows, for working out a refund later. */
function penaltySlabs(o: Obj): HotelPenalty[] | undefined {
  const c = obj(o.cancellation);
  const out: HotelPenalty[] = [];
  for (const p of arr(c.penalties).map(obj)) {
    const amount = num(p.amount);
    if (amount === undefined) continue;
    const from = parseTj(p.from);
    const to = parseTj(p.to);
    out.push({ from: Number.isFinite(from) ? from : undefined, to: Number.isFinite(to) ? to : undefined, amount });
  }
  if (out.length) return out;
  // A room marked non-refundable keeps everything from now on.
  if (c.isRefundable === false) return [{ amount: Number.MAX_SAFE_INTEGER }];
  return undefined;
}

/** End of the free-cancellation window, as a timestamp. */
function freeCancelEnd(o: Obj): number | undefined {
  const c = obj(o.cancellation);
  if (c.isRefundable === false) return undefined;
  const now = Date.now();
  for (const p of arr(c.penalties).map(obj)) {
    const from = parseTj(p.from);
    const to = parseTj(p.to);
    if (num(p.amount) === 0 && Number.isFinite(to) && (!Number.isFinite(from) || from <= now) && now < to) return to;
  }
  const deadline = parseTj(c.deadlineDateTime);
  if (c.isRefundable === true && Number.isFinite(deadline) && deadline > now) return deadline;
  return undefined;
}

const prettyMeal = (m?: string) => (m ? m.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase()) : "Room only");

function inclusions(o: Obj): string[] {
  const out = arr(o.inclusions)
    .map((x) => fixFreeWording(cleanText(typeof x === "string" ? x.slice(0, 2000) : x)))
    .filter((x) => !!x && x.length <= 180);
  return [...new Set(out)].slice(0, 10);
}

function usable(o: Obj) {
  const p = obj(o.pricing);
  return !!str(o.optionId, 200) && p.currency === "INR" && num(p.totalPrice) !== undefined && obj(o.inventory).available !== false;
}

function mapOption(o: Obj, nights: number, q: HotelSearch): RoomOption {
  const p = obj(o.pricing);
  const total = Math.round(num(p.totalPrice) ?? 0);
  const rooms = arr(o.roomInfo).map(obj);
  const names = rooms.map((r) => str(r.name, 200)).filter(Boolean) as string[];
  const guests = rooms.reduce((a, r) => a + (num(r.adults) ?? 0) + (num(r.children) ?? 0), 0);
  const end = freeCancelEnd(o);
  return {
    id: String(o.optionId),
    roomName: names.length ? names.join(" + ") : "Room",
    roomIds: [...new Set(rooms.flatMap((r) => [r.roomTypeId, r.room_type_id, r.mappedRoomId, r.mrid, r.srid, r.roomId, r.rid].map((v) => (v === undefined || v === null ? "" : String(v))).filter(Boolean)))],
    meal: prettyMeal(str(o.mealBasis)),
    bed: "",
    maxGuests: guests || q.rooms.reduce((a, r) => a + r.adults + r.children, 0),
    refundable: end !== undefined || obj(o.cancellation).isRefundable === true,
    freeCancelUntil: end !== undefined ? istDay(end) : undefined,
    total,
    perNight: Math.round(total / nights),
    taxes: Math.round(num(p.mft) ?? 0),
    inclusions: inclusions(o),
  };
}

function mapSummary(id: string, listing: Obj, c: Obj, q: HotelSearch, cheapest?: RoomOption): HotelSummary {
  const nights = nightsBetween(q.checkIn, q.checkOut);
  const src = (k: string) => listing[k] ?? c[k];
  const address = obj(obj(obj(src("locale")).address));
  const stars = num(src("star_rating")) ?? num(src("rt")) ?? 0;
  const { offered, notOffered } = splitAmenities(
    Object.values(obj(src("amenities")))
      .map((a) => str(obj(a).name, 80))
      .filter(Boolean) as string[],
  );
  const geo = obj(obj(src("locale")).coordinates ?? src("geolocation") ?? src("gl"));
  const lat = num(geo.latitude ?? geo.lat ?? geo.lt);
  const lng = num(geo.longitude ?? geo.lng ?? geo.ln);
  const city = str(address.city, 120) || CITY_BY_CODE[q.city]?.name || "";
  const full = str(address.fulladdr, 1000) || "";
  const tags: string[] = [];
  if (cheapest?.freeCancelUntil) tags.push("Free cancellation");
  if (cheapest && /breakfast/i.test(cheapest.meal)) tags.push("Breakfast included");
  const total = cheapest?.total ?? 0;
  return {
    id,
    name: str(src("name"), 300) || "Hotel",
    stars: Math.min(5, Math.max(0, Math.round(stars))),
    rating: 0,
    reviews: 0,
    area: areaOf(full, city),
    city: tidyPlace(city),
    address: placeLine(full),
    lat,
    lng,
    image: photo(listing) ?? photo(c),
    art: Number(id.slice(-2)) % 16 || 0,
    amenities: [...offered.slice(0, 10), ...notOffered.slice(0, 4)],
    tags,
    fromPrice: Math.round(total / nights),
    totalFrom: total,
    propertyType: str(obj(src("property_type")).name, 80) || "Hotel",
    checkInTime: str(obj(src("checkin")).begin_time, 20),
    checkOutTime: str(obj(src("checkout")).time, 20),
  };
}

const roomsBody = (q: HotelSearch) =>
  q.rooms.map((r) => ({
    adults: r.adults,
    ...(r.children ? { children: r.children, childAge: Array.from({ length: r.children }, (_, i) => r.childAges?.[i] ?? 8) } : {}),
  }));
const queryKey = (id: string, q: HotelSearch) => `${id}|${q.checkIn}|${q.checkOut}|${JSON.stringify(roomsBody(q))}${q.nationality ? `|${q.nationality}` : ""}`;
const baseBody = (q: HotelSearch, correlationId: string) => ({
  checkIn: q.checkIn,
  checkOut: q.checkOut,
  rooms: roomsBody(q),
  currency: "INR",
  nationality: q.nationality ?? NATIONALITY,
  correlationId,
  timeoutMs: 13000,
});

async function summaryFor(id: string, q: HotelSearch): Promise<HotelSummary> {
  const known = S.summary.get(queryKey(id, q)) ?? S.summary.get(id);
  if (known) return known;
  const c = (await content([id]))[id] ?? {};
  return mapSummary(id, {}, c, q);
}

/* ---------------- provider ---------------- */

export const tripjackHotels: HotelProvider = {
  name: "TRIPJACK",
  async search(q) {
    if (!CITY_BY_CODE[q.city]) return [];
    const hids = await hotelIdsFor(q.city);
    if (!hids.length) {
      console.warn("[tripjack-hotel] no TripJack hotels found for", q.city);
      return [];
    }
    const correlationId = randomUUID();
    const res = await tjh<{ hotels?: unknown[]; correlationId?: string }>("hms", "/hms/v3/hotel/listing", { ...baseBody(q, correlationId), hids: hids.map(Number) }, { timeoutMs: 45000 });
    const corr = str(res.correlationId, 200) || correlationId;
    const nights = nightsBetween(q.checkIn, q.checkOut);
    const priced = arr(res.hotels)
      .map(obj)
      .map((h) => {
        const id = String(h.hotelId ?? h.tjHotelId ?? "");
        const opts = arr(h.options).map(obj).filter(usable).map((o) => mapOption(o, nights, q)).sort((a, b) => a.total - b.total);
        return { id, h, cheapest: opts[0] };
      })
      .filter((x) => /^\d{1,30}$/.test(x.id) && x.cheapest && x.h.is_active !== false)
      .sort((a, b) => a.cheapest!.total - b.cheapest!.total);
    const c = await content(priced.slice(0, 60).map((x) => x.id));
    let list = priced.map((x) => mapSummary(x.id, x.h, c[x.id] ?? {}, q, x.cheapest));
    if (q.stars?.length) list = list.filter((s) => !s.stars || q.stars!.includes(s.stars));
    for (const s of list) {
      S.summary.set(queryKey(s.id, q), s);
      S.summary.set(s.id, s);
      S.correlation.set(queryKey(s.id, q), corr);
    }
    return list;
  },

  async detail(id, q) {
    if (!/^\d{1,30}$/.test(id)) return null;
    const correlationId = S.correlation.get(queryKey(id, q)) ?? randomUUID();
    const [res, c] = await Promise.all([
      tjh<{ reviewHash?: string; options?: unknown[]; correlationId?: string }>("hms", "/hms/v3/hotel/pricing", { ...baseBody(q, correlationId), hid: id }, { timeoutMs: 45000 }),
      content([id]),
    ]);
    const reviewHash = str(res.reviewHash, 8192);
    const corr = str(res.correlationId, 200) || correlationId;
    const nights = nightsBetween(q.checkIn, q.checkOut);
    const opts = arr(res.options).map(obj).filter(usable);
    // No rooms for these dates: show the hotel with an empty room list rather than an error.
    if (opts.length && !reviewHash) throw new SupplierError("Room availability could not be checked. Please try again.", "NO_REVIEW_HASH");
    const rooms = opts.map((o) => mapOption(o, nights, q)).sort((a, b) => a.total - b.total);
    if (reviewHash) for (const r of rooms) S.options.set(r.id, { hid: id, reviewHash, correlationId: corr, total: r.total, query: queryKey(id, q) });
    const base = S.summary.get(queryKey(id, q)) ?? mapSummary(id, obj(res), c[id] ?? {}, q, rooms[0]);
    const cc = c[id] ?? {};
    const desc = description(cc);
    const gallery = (() => {
      const all = hotelPhotos(cc.images);
      // Keep the listing's own photo first if it isn't in the list.
      const img = base.image ?? photo(cc);
      return img && !all.some((p) => photoKey(p.url) === photoKey(img)) ? [{ url: img, thumb: img }, ...all] : all;
    })();
    const types = contentRooms(cc.rooms);
    for (const r of rooms) {
      const m = roomPhotos({ roomIds: r.roomIds ?? [], name: r.roomName.split(" + ")[0] }, types, gallery);
      r.photos = m.photos;
      if (!r.sizeSqft && m.room?.sizeSqft) r.sizeSqft = m.room.sizeSqft;
      if (!r.bed && m.room?.bed) r.bed = m.room.bed;
    }
    const d: HotelDetail = {
      ...base,
      image: base.image ?? photo(cc),
      fromPrice: rooms[0]?.perNight ?? base.fromPrice,
      totalFrom: rooms[0]?.total ?? base.totalFrom,
      description: desc.text,
      about: desc.about,
      photos: gallery,
      checkInTime: str(obj(cc.checkin).begin_time, 20) ?? "",
      checkOutTime: str(obj(cc.checkout).time, 20) ?? "",
      policies: [],
      rooms,
      gallery: [],
    };
    return d;
  },

  async inCity(hotelId, city) {
    return !!CITY_BY_CODE[city] && (await hotelIdsFor(city)).includes(hotelId);
  },

  async review(hotelId, optionId, q) {
    const ctx = S.options.get(optionId);
    // The price belongs to the dates and guests it was quoted for, not to whatever the browser sends now.
    if (!ctx || ctx.hid !== hotelId || ctx.query !== queryKey(hotelId, q)) throw new SupplierError("Room prices changed. Please reopen the hotel and pick a room again.", "ROOM_EXPIRED");
    const res = await tjh<{ bookingId?: string; option?: unknown; onholdAllowed?: boolean }>("hms", "/hms/v3/hotel/review", { hid: hotelId, optionId, reviewHash: ctx.reviewHash, correlationId: ctx.correlationId }, { timeoutMs: 45000 });
    const o = obj(res.option);
    if (!res.bookingId || !usable({ ...o, optionId: o.optionId ?? optionId })) throw new SupplierError("Room no longer available", "ROOM_UNAVAILABLE");
    const room = mapOption({ ...o, optionId: o.optionId ?? optionId }, nightsBetween(q.checkIn, q.checkOut), q);
    const cancelEnd = freeCancelEnd(o);
    const hotel = await summaryFor(hotelId, q);
    const changed = room.total !== ctx.total;
    const compliance = obj(o.compliance);
    // A held room has to be paid for before the deadline, or TripJack lets it go.
    const deadline = parseTj(obj(o.cancellation).deadlineDateTime ?? o.deadlineDateTime);
    const holdAllowed = res.onholdAllowed === true && Number.isFinite(deadline) && deadline > Date.now();
    return {
      supplierRef: String(res.bookingId),
      hotel,
      room,
      total: room.total,
      priceChanged: changed,
      oldTotal: changed ? ctx.total : undefined,
      cancellation: cancelEnd !== undefined ? `Free cancellation until ${istTime(cancelEnd)}` : room.refundable ? "Cancellation charges may apply" : "Non-refundable",
      penalties: penaltySlabs(o),
      ...(compliance.panRequired === true ? { panRequired: true } : {}),
      ...(compliance.passportRequired === true ? { passportRequired: true } : {}),
      ...(holdAllowed ? { holdAllowed: true, holdUntil: new Date(deadline).toISOString() } : {}),
    };
  },

  async book(r): Promise<BookResult> {
    let said = "";
    try {
      // A held room already has its guests: it only needs paying for.
      if (r.extra?.held) await tjh("booker", "/oms/v3/hotel/confirm-book", { bookingId: r.supplierRef, paymentInfos: [{ amount: r.amount }] });
      else await tjh("booker", "/oms/v3/hotel/book", bookBody(r, [{ amount: r.amount }]));
    } catch (e) {
      // Never send Book twice: read the booking back instead, whatever the error was.
      said = (e as Error).message;
      console.warn("[tripjack-hotel] book reply was an error; reading the booking back", said);
    }
    const unclear = (why: string) => `TripJack ${said ? `answered the booking with an error (${said})` : "took the booking"}${why}.`;
    // A slow read-back isn't a failure: the stay may be booked, so it waits as pending and is checked again.
    try {
      const res = await hotelStatus(r.supplierRef);
      // A room still only on hold after paying means the confirmation didn't take.
      if (r.extra?.held && res.onHold) return { ...res, staffNote: unclear(" but still shows the room on hold") };
      return res.status === "PENDING" && said ? { ...res, staffNote: unclear(" and still shows it as in progress") } : res;
    } catch (e) {
      return {
        ok: true,
        supplierRef: r.supplierRef,
        status: "PENDING",
        confirmationNo: r.supplierRef,
        message: "Your stay is being confirmed with the hotel",
        staffNote: unclear(`, and reading it back failed (${(e as Error).message})`),
      };
    }
  },

  /** Books without payment. TripJack keeps the room until the deadline it gave at review, then cancels it. */
  async hold(r): Promise<BookResult> {
    let said: Error | undefined;
    try {
      await tjh("booker", "/oms/v3/hotel/book", bookBody(r));
    } catch (e) {
      said = e as Error;
      console.warn("[tripjack-hotel] hold reply was an error; reading the booking back", said.message);
    }
    // TripJack takes a while to show the hold.
    for (let i = 0; i < pace.holdChecks; i++) {
      if (i) await sleep(pace.holdGap);
      const res = await hotelStatus(r.supplierRef).catch(() => null);
      if (res?.onHold) return { ok: true, supplierRef: r.supplierRef, status: "PENDING", confirmationNo: r.supplierRef, message: "Room on hold" };
      if (res?.status === "FAILED") break;
    }
    return { ok: false, supplierRef: r.supplierRef, status: "FAILED", message: said?.message ?? "TripJack didn't confirm the hold" };
  },

  status: (supplierRef) => hotelStatus(supplierRef),

  async cancelQuote(_supplierRef, ctx) {
    const pen = (ctx.itinerary as { penalties?: HotelPenalty[] } | undefined)?.penalties;
    const charges = hotelPenaltyAt(pen, ctx.paid);
    if (charges === undefined) return { charges: ctx.paid, refund: 0, message: "The hotel's cancellation charges weren't saved with this booking, so no refund is assumed. Our team will confirm the hotel's charges before any refund." };
    return { charges, refund: Math.max(0, ctx.paid - charges) };
  },

  async cancel(supplierRef) {
    try {
      // A cancellation can take TripJack longer than other calls; the web server gives up after 120 s.
      await tjh("booker", `/oms/v3/hotel/cancel-booking/${encodeURIComponent(supplierRef)}`, undefined, { method: "POST", timeoutMs: 75000 });
    } catch (e) {
      // No clear answer: the booking itself says whether it was cancelled. The cancel isn't sent twice.
      if (!isUncertain(e)) throw e;
      const s = await this.cancelStatus!(supplierRef).catch(() => null);
      if (s?.state !== "DONE") throw e;
      return { ok: true, message: CANCEL_UNANSWERED };
    }
    for (let i = 0; i < 3; i++) {
      await new Promise((ok) => setTimeout(ok, 2000));
      const s = await this.cancelStatus!(supplierRef).catch(() => null);
      if (s?.state === "DONE") return { ok: true };
    }
    return { ok: true, pending: true, message: "Cancellation sent to the hotel" };
  },

  async cancelStatus(supplierRef) {
    const d = await tjh<{ order?: { status?: string } }>("booker", "/oms/v3/hotel/booking-details", { bookingId: supplierRef });
    const st = String(d.order?.status ?? "").toUpperCase();
    if (st === "CANCELLED") return { state: "DONE" as const };
    if (st === "SUCCESS" || st === "CONFIRMED" || st === "PENDING" || st === "IN_PROGRESS" || st === "ON_HOLD" || st === "") return { state: "PENDING" as const };
    return { state: "PENDING" as const, message: `Hotel status: ${st.toLowerCase()}` };
  },
};

export const CANCEL_UNANSWERED = "TripJack's answer to the cancellation didn't arrive, but the booking reads as cancelled";

/** One entry per room in search order, naming every guest in it. */
function bookBody(r: BookRequest, paymentInfos?: { amount: number }[]) {
  const digits = r.contact.phone.replace(/\D/g, "");
  const national = digits.length > 10 && digits.startsWith("91") ? digits.slice(-10) : digits;
  return {
    bookingId: r.supplierRef,
    type: "HOTEL",
    ...(paymentInfos ? { paymentInfos } : {}),
    deliveryInfo: { emails: [r.contact.email], contacts: [national], code: ["+91"] },
    roomTravellerInfo: guestsByRoom(r).map((guests) => ({
      travellerInfo: guests.map((t) => ({
        ti: t.title,
        pt: t.type,
        fN: t.firstName,
        lN: t.lastName,
        ...(t.pan ? { pan: t.pan } : {}),
        ...(t.passportNo ? { pNum: t.passportNo, pDoE: t.passportExpiry, dob: t.dob } : {}),
      })),
    })),
    ...(r.gst ? { gstInfo: { gstNumber: r.gst.number, registeredName: r.gst.name, email: r.gst.email, mobile: r.gst.phone, address: r.gst.address } } : {}),
  };
}

/** The travellers are listed room by room. Bookings made before every guest was asked for have one per room. */
function guestsByRoom(r: BookRequest) {
  const rooms = Math.max(1, (r.extra?.rooms as number) || 1);
  const occupancy = r.extra?.occupancy as HotelSearch["rooms"] | undefined;
  const sizes = occupancy?.map((x) => x.adults + x.children);
  if (sizes && sizes.reduce((a, n) => a + n, 0) === r.travellers.length) {
    let at = 0;
    return sizes.map((n) => r.travellers.slice(at, (at += n)));
  }
  const per = Math.ceil(r.travellers.length / rooms);
  return Array.from({ length: rooms }, (_, i) => r.travellers.slice(i * per, (i + 1) * per));
}

async function hotelStatus(supplierRef: string): Promise<BookResult & { onHold?: boolean }> {
  const d = await tjh<{ order?: { status?: string } }>("booker", "/oms/v3/hotel/booking-details", { bookingId: supplierRef });
  const st = String(d.order?.status ?? "");
  const ok = st === "SUCCESS" || st === "CONFIRMED";
  const failed = st === "FAILED" || st === "ABORTED" || st === "CANCELLED";
  // Still in progress isn't a failure: only a definite no may be refunded.
  return { ok: !failed, supplierRef, status: ok ? "CONFIRMED" : failed ? "FAILED" : "PENDING", confirmationNo: supplierRef, ...(st === "ON_HOLD" ? { onHold: true } : {}) };
}

/**
 * Reads TripJack's city list and the hotel ids of the given cities ahead of time (ids only, no prices
 * and no photos, to stay light on memory), so the first hotel search after a restart doesn't pay for it. Runs one call at a time.
 */
export async function warmHotelStatic(cityCodes: string[]) {
  const t0 = Date.now();
  let ok = 0;
  const fixed = configuredRegions();
  for (const code of cityCodes) {
    try {
      // Wait for the whole list here, however long TripJack makes us wait; only shoppers get the short wait.
      if (!fixed[code]?.length) await allRegions();
      if (code !== cityCodes[0]) await sleep(pace.gap);
      if ((await hotelIdsFor(code)).length) ok++;
    } catch (e) {
      // Usually the city list itself failed (key, network): stop rather than retry it per city.
      console.warn("[tripjack-hotel] warm-up stopped at", code, (e as Error).message);
      break;
    }
  }
  console.info(`[tripjack-hotel] warm-up: ${ok}/${cityCodes.length} cities ready in ${Math.round((Date.now() - t0) / 1000)}s`);
  return ok;
}
