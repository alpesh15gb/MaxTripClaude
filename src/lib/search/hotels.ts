import "server-only";
import { canSearchLive, takeLiveSearch, type Visitor } from "./limit";
// Cached hotel search and room pricing on top of the active supplier.
import { answeredAt, cached, warm, type CachePolicy } from "@/lib/search-cache";
import { hotels, supplierMode, type HotelSearch } from "@/lib/providers";
import { useSearchStore } from "./store";

useSearchStore();

const MIN = 60_000;
const roomsKey = (q: HotelSearch) => q.rooms.map((r) => `${r.adults}-${r.children}${r.childAges?.length ? ":" + r.childAges.join(".") : ""}`).join(",");
export const hotelKey = (q: HotelSearch) => ["H", supplierMode(), q.city, q.checkIn, q.checkOut, roomsKey(q), (q.stars ?? []).join(".")].join("|");
const detailKey = (id: string, q: HotelSearch) => ["HD", supplierMode(), id, q.checkIn, q.checkOut, roomsKey(q)].join("|");

// Listing prices are "from" prices; the room list and the review re-check them. Kept in the database
// too, so they survive a restart.
const LIST: CachePolicy = {
  freshMs: (Number(process.env.HOTEL_CACHE_FRESH_MIN) || 15) * MIN,
  staleMs: (Number(process.env.HOTEL_CACHE_STALE_MIN) || 180) * MIN,
  persist: true,
};
// Room options carry the supplier's review token (kept 10 minutes), so never serve rooms older than 4 minutes.
const ROOMS: CachePolicy = { freshMs: 4 * MIN, staleMs: 4 * MIN };

async function supplierSearch(q: HotelSearch) {
  const t0 = Date.now();
  const res = await hotels().search(q);
  if (supplierMode() === "TRIPJACK") console.info(`[search] hotels ${q.city} ${q.checkIn}..${q.checkOut} ${Date.now() - t0}ms ${res.length} hotels`);
  return res;
}

export const searchHotels = (q: HotelSearch, opts: { fresh?: boolean; visitor?: Visitor | null } = {}) => {
  const v = opts.visitor ?? null;
  const fetcher = () => {
    takeLiveSearch(v);
    return supplierSearch(q);
  };
  return cached(hotelKey(q), LIST, fetcher, { bypass: opts.fresh && canSearchLive(v) });
};
export const warmHotels = (q: HotelSearch) => warm(hotelKey(q), LIST, () => supplierSearch(q));
export const hotelAnsweredAt = (q: HotelSearch) => answeredAt(hotelKey(q));

export const hotelDetail = (id: string, q: HotelSearch, visitor: Visitor | null = null) =>
  cached(detailKey(id, q), ROOMS, () => {
    takeLiveSearch(visitor);
    return hotels().detail(id, q);
  });
export const warmHotelDetail = (id: string, q: HotelSearch) => warm(detailKey(id, q), ROOMS, () => hotels().detail(id, q));
