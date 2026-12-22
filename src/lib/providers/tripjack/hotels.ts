// TripJack Hotel API v3 adapter.
// Flow: city -> TripJack region ids -> hotel ids (static mapping) -> listing (live prices)
// -> pricing (room options + reviewHash) -> review (bookingId) -> book -> booking details.
// Field names follow the v3 responses the earlier MaxTravel app handled in production.
import { cleanText, fixFreeWording, placeLine, splitAmenities, tidyPlace } from "@/lib/hotels/text";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { TtlMap } from "@/lib/ttl-map";
import { tjh } from "./hotel-client";
import { CITIES, CITY_BY_CODE } from "../mock/data";
import type { BookResult, HotelDetail, HotelPenalty, HotelProvider, HotelSearch, HotelSummary, RoomOption, HotelAbout } from "../types";
import { aboutSummary, contentRooms, hotelAbout, hotelPhotos, photoKey, plainText, roomPhotos } from "./hotel-content";
import { hotelPenaltyAt } from "../penalties";
import { SupplierError } from "../types";
import { nightsBetween } from "@/lib/format";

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
  };
}
const S = (g.__tjHotel ??= makeState());

/* ---------------- city -> TripJack region ids ---------------- */

// Names TripJack may use for our cities (its city list uses its own spellings).
const ALIASES: Record<string, string[]> = {
  GOA: ["Goa", "North Goa", "South Goa", "Panaji", "Panjim", "Calangute", "Candolim", "Baga"],
  DEL: ["New Delhi", "Delhi"],
  BOM: ["Mumbai", "Bombay"],
  BLR: ["Bengaluru", "Bangalore"],
  COK: ["Kochi", "Cochin"],
  MAA: ["Chennai", "Madras"],
  CCU: ["Kolkata", "Calcutta"],
  DPS: ["Bali", "Denpasar"],
};
const COUNTRY: Record<string, string[]> = { UAE: ["United Arab Emirates", "UAE"] };
const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
const cityNames = (code: string) => (ALIASES[code] ?? [CITY_BY_CODE[code]?.name ?? code]).map(norm);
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

/** Kept in the app's own folder: anyone on the server can write to the shared temp folder. */
const regionFile = () => join(process.env.MAXTRAVEL_CACHE_DIR || join(process.cwd(), ".next", "cache"), "maxtravel", "hotel-regions.json");

/** Only our own cities with ids that look like TripJack's. */
function savedRegions(v: unknown): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const [code, ids] of Object.entries(obj(v))) {
    const ok = arr(ids).map(String).filter((s) => /^\d{1,30}$/.test(s));
    if (CITY_BY_CODE[code] && ok.length) out[code] = ok;
  }
  return out;
}

/** Reads TripJack's whole city list once and keeps the region ids of our cities. */
async function scanRegions(): Promise<Record<string, string[]>> {
  try {
    const saved = JSON.parse(await readFile(regionFile(), "utf8")) as { at: number; regions: unknown };
    const regions = savedRegions(saved.regions);
    if (Date.now() - saved.at < 7 * 24 * 60 * MIN && Object.keys(regions).length) return regions;
  } catch {
    /* none saved yet */
  }
  const want = CITIES.map((c) => ({ code: c.code, names: new Set(cityNames(c.code)), countries: new Set(countryNames(c.country)) }));
  const found: Record<string, string[]> = {};
  let cursor: string | undefined;
  let pages = 0;
  const started = Date.now();
  do {
    const res = await tjh<{ hotelCityRegionIds?: unknown[]; hasMore?: boolean; nextCursor?: unknown }>(
      "hms",
      `/hms/v3/content/fetch-city-regionIds?limit=2000${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
      undefined,
      { method: "GET", timeoutMs: 30000 },
    );
    for (const raw of arr(res.hotelCityRegionIds)) {
      const r = obj(raw);
      const id = r.cityRegionId != null ? String(r.cityRegionId) : "";
      if (!/^\d{1,30}$/.test(id)) continue;
      const city = norm(String(r.cityName ?? ""));
      const country = norm(String(r.countryName ?? ""));
      for (const w of want) if (w.names.has(city) && w.countries.has(country)) (found[w.code] ??= []).includes(id) || found[w.code].push(id);
    }
    const next = res.hasMore ? String(res.nextCursor ?? "") : "";
    if (res.hasMore && (!next || next === cursor)) break;
    cursor = next || undefined;
    pages++;
  } while (cursor && pages < 1000);
  console.warn("[tripjack-hotel] city list read:", pages + 1, "pages in", Math.round((Date.now() - started) / 1000), "s; cities matched:", Object.keys(found).sort().join(" ") || "none");
  await mkdir(dirname(regionFile()), { recursive: true, mode: 0o700 })
    .then(() => writeFile(regionFile(), JSON.stringify({ at: Date.now(), regions: found }), { mode: 0o600 }))
    .catch(() => {});
  return found;
}

async function regionIds(code: string): Promise<string[]> {
  const fixed = configuredRegions()[code];
  if (fixed?.length) return fixed;
  if (S.regions) return S.regions[code] ?? [];
  if (!S.regionScan) {
    S.regionScan = scanRegions().then(
      (r) => (S.regions = r),
      (e) => {
        S.regionScan = null;
        throw e;
      },
    );
  }
  // The first search reads TripJack's city list. Don't hold the page longer than ~25s for it.
  const ready = await Promise.race([S.regionScan, new Promise<null>((r) => setTimeout(() => r(null), 25000))]);
  if (!ready) throw new SupplierError("Hotel search is getting ready. Please try again in a minute.", "WARMING");
  return ready[code] ?? [];
}

async function hotelIdsFor(code: string): Promise<string[]> {
  const cached = S.hids.get(code);
  if (cached) return cached;
  const regions = await regionIds(code);
  if (!regions.length) return [];
  const res = await tjh<{ hotels?: unknown[] }>("hms", "/hms/v3/content/fetch-hotel-mapping", { regionIds: regions.slice(0, 20), page: 0, size: 100 }, { timeoutMs: 20000 });
  const ids = [...new Set(arr(res.hotels).map((h) => String(obj(h).tjHotelId ?? "")).filter((s) => /^\d{1,30}$/.test(s)))].slice(0, 100);
  if (ids.length) S.hids.set(code, ids);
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
    area: tidyPlace(full.split(",").slice(-3, -2)[0]) || tidyPlace(city),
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
  };
}

const roomsBody = (q: HotelSearch) =>
  q.rooms.map((r) => ({
    adults: r.adults,
    ...(r.children ? { children: r.children, childAge: Array.from({ length: r.children }, (_, i) => r.childAges?.[i] ?? 8) } : {}),
  }));
const queryKey = (id: string, q: HotelSearch) => `${id}|${q.checkIn}|${q.checkOut}|${JSON.stringify(roomsBody(q))}`;
const baseBody = (q: HotelSearch, correlationId: string) => ({
  checkIn: q.checkIn,
  checkOut: q.checkOut,
  rooms: roomsBody(q),
  currency: "INR",
  nationality: NATIONALITY,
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
    const res = await tjh<{ bookingId?: string; option?: unknown }>("hms", "/hms/v3/hotel/review", { hid: hotelId, optionId, reviewHash: ctx.reviewHash, correlationId: ctx.correlationId }, { timeoutMs: 45000 });
    const o = obj(res.option);
    if (!res.bookingId || !usable({ ...o, optionId: o.optionId ?? optionId })) throw new SupplierError("Room no longer available", "ROOM_UNAVAILABLE");
    const room = mapOption({ ...o, optionId: o.optionId ?? optionId }, nightsBetween(q.checkIn, q.checkOut), q);
    const cancelEnd = freeCancelEnd(o);
    const hotel = await summaryFor(hotelId, q);
    const changed = room.total !== ctx.total;
    return {
      supplierRef: String(res.bookingId),
      hotel,
      room,
      total: room.total,
      priceChanged: changed,
      oldTotal: changed ? ctx.total : undefined,
      cancellation: cancelEnd !== undefined ? `Free cancellation until ${istTime(cancelEnd)}` : room.refundable ? "Cancellation charges may apply" : "Non-refundable",
      penalties: penaltySlabs(o),
    };
  },

  async book(r): Promise<BookResult> {
    const rooms = Math.max(1, (r.extra?.rooms as number) || 1);
    const per = Math.ceil(r.travellers.length / rooms);
    const digits = r.contact.phone.replace(/\D/g, "");
    const national = digits.length > 10 && digits.startsWith("91") ? digits.slice(-10) : digits;
    try {
      await tjh("booker", "/oms/v3/hotel/book", {
        bookingId: r.supplierRef,
        type: "HOTEL",
        paymentInfos: [{ amount: r.amount }],
        deliveryInfo: { emails: [r.contact.email], contacts: [national], code: ["+91"] },
        roomTravellerInfo: Array.from({ length: rooms }, (_, i) => ({
          travellerInfo: r.travellers.slice(i * per, (i + 1) * per).map((t) => ({ ti: t.title, pt: t.type, fN: t.firstName, lN: t.lastName })),
        })),
        ...(r.gst ? { gstInfo: { gstNumber: r.gst.number, registeredName: r.gst.name, email: r.gst.email, mobile: r.gst.phone, address: r.gst.address } } : {}),
      });
    } catch (e) {
      // Never send Book twice: read the booking back instead, whatever the error was.
      console.warn("[tripjack-hotel] book reply was an error; reading the booking back", (e as Error).message);
    }
    // A slow read-back isn't a failure: the stay may be booked, so it waits as pending and is checked again.
    return hotelStatus(r.supplierRef).catch((e) => ({
      ok: true,
      supplierRef: r.supplierRef,
      status: "PENDING" as const,
      confirmationNo: r.supplierRef,
      message: `Your stay is being confirmed with the hotel (${(e as Error).message})`,
    }));
  },

  status: (supplierRef) => hotelStatus(supplierRef),

  async cancelQuote(_supplierRef, ctx) {
    const pen = (ctx.itinerary as { penalties?: HotelPenalty[] } | undefined)?.penalties;
    const charges = hotelPenaltyAt(pen, ctx.paid);
    if (charges === undefined) return { charges: ctx.paid, refund: 0, message: "The hotel's cancellation charges weren't saved with this booking, so no refund is assumed. Our team will confirm the hotel's charges before any refund." };
    return { charges, refund: Math.max(0, ctx.paid - charges) };
  },

  async cancel(supplierRef) {
    await tjh("booker", `/oms/v3/hotel/cancel-booking/${encodeURIComponent(supplierRef)}`, undefined, { method: "POST" });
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

async function hotelStatus(supplierRef: string): Promise<BookResult> {
  const d = await tjh<{ order?: { status?: string } }>("booker", "/oms/v3/hotel/booking-details", { bookingId: supplierRef });
  const st = String(d.order?.status ?? "");
  const ok = st === "SUCCESS" || st === "CONFIRMED";
  const failed = st === "FAILED" || st === "ABORTED" || st === "CANCELLED";
  // Still in progress isn't a failure: only a definite no may be refunded.
  return { ok: !failed, supplierRef, status: ok ? "CONFIRMED" : failed ? "FAILED" : "PENDING", confirmationNo: supplierRef };
}

/**
 * Reads TripJack's city list and the hotel ids of the given cities ahead of time (ids only, no prices
 * and no photos, to stay light on memory), so the first hotel search after a restart doesn't pay for it. Runs one call at a time.
 */
export async function warmHotelStatic(cityCodes: string[]) {
  const t0 = Date.now();
  let ok = 0;
  for (const code of cityCodes) {
    try {
      if ((await hotelIdsFor(code)).length) ok++;
    } catch (e) {
      // Usually the city list itself failed (key, network): stop rather than retry it per city.
      console.warn("[tripjack-hotel] warm-up stopped at", code, (e as Error).message);
      break;
    }
  }
  console.info(`[tripjack-hotel] warm-up: ${ok}/${cityCodes.length} cities ready in ${Math.round((Date.now() - t0) / 1000)}s`);
}
