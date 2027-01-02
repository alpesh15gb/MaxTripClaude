import { AMENITIES, CITY_BY_CODE, HOTEL_BRAND_WORDS } from "./data";
import { between, pick, rng } from "./rng";
import type { BookResult, HotelDetail, HotelPenalty, HotelProvider, HotelSearch, HotelSummary, RoomOption } from "../types";
import { hotelPenaltyAt } from "../penalties";
import { SupplierError } from "../types";
import { nightsBetween } from "@/lib/format";

const ROOM_TYPES = [
  { name: "Deluxe Room", bed: "1 King bed", size: 280, guests: 2 },
  { name: "Superior Twin", bed: "2 Single beds", size: 300, guests: 2 },
  { name: "Premium Room with View", bed: "1 King bed", size: 340, guests: 3 },
  { name: "Executive Club Room", bed: "1 King bed", size: 380, guests: 3 },
  { name: "Junior Suite", bed: "1 King bed + sofa bed", size: 520, guests: 4 },
  { name: "Family Suite", bed: "2 Queen beds", size: 640, guests: 5 },
];
const MEALS = [
  { m: "Room only", mult: 1, inc: [] as string[] },
  { m: "Breakfast included", mult: 1.12, inc: ["Breakfast for all guests"] },
  { m: "Breakfast & dinner", mult: 1.32, inc: ["Breakfast", "Dinner buffet"] },
];
const PROPERTY_TYPES = ["Hotel", "Resort", "Boutique hotel", "Villa", "Heritage hotel", "Apartment"];

function hotelsForCity(cityCode: string): HotelSummary[] {
  const city = CITY_BY_CODE[cityCode];
  if (!city) return [];
  const r = rng(`hotels-${cityCode}`);
  const n = 28;
  const used = new Set<string>();
  const list: HotelSummary[] = [];
  const intl = city.country !== "India";
  for (let i = 0; i < n; i++) {
    let name = "";
    do {
      name = `${pick(r, HOTEL_BRAND_WORDS.prefix)} ${pick(r, HOTEL_BRAND_WORDS.core)}`;
    } while (used.has(name));
    used.add(name);
    const stars = pick(r, [2, 3, 3, 3, 4, 4, 4, 5, 5]);
    r(); // was a made-up guest rating; the draw stays so the rest of each sample hotel is unchanged
    const base = (intl ? 5200 : 1400) * Math.pow(1.62, stars - 2) * (0.75 + r() * 0.6);
    const area = pick(r, city.areas);
    const amen = [...AMENITIES].sort(() => r() - 0.5).slice(0, between(r, 5, 10));
    if (stars >= 4 && !amen.includes("Pool")) amen.unshift("Pool");
    const tags: string[] = [];
    if (r() > 0.35) tags.push("Free cancellation");
    if (r() > 0.5) tags.push("Breakfast included");
    if (r() > 0.8) tags.push("Couple friendly");
    if (r() > 0.88) tags.push("Pay at hotel");
    list.push({
      id: `${cityCode}-${i + 1}`,
      name: name.replace("Hotel Hotel", "Hotel"),
      stars,
      // No invented guest ratings or review counts, even in the sandbox: the site is public.
      rating: 0,
      reviews: (r(), 0),
      area,
      city: city.name,
      address: `${between(r, 1, 240)}, ${area}, ${city.name}`,
      art: between(r, 0, 15),
      amenities: amen,
      tags,
      fromPrice: Math.round(base / 10) * 10,
      totalFrom: 0,
      propertyType: stars === 5 && r() > 0.5 ? "Resort" : pick(r, PROPERTY_TYPES),
    });
  }
  return list;
}

function roomsFor(h: HotelSummary, q: HotelSearch): RoomOption[] {
  const r = rng(`rooms-${h.id}`);
  const nights = nightsBetween(q.checkIn, q.checkOut);
  const roomsCount = q.rooms.length || 1;
  const guestsPerRoom = Math.max(...q.rooms.map((x) => x.adults + x.children), 1);
  const types = ROOM_TYPES.filter((t) => t.guests >= guestsPerRoom).slice(0, between(r, 2, 4));
  const out: RoomOption[] = [];
  types.forEach((t, ti) => {
    const roomBase = h.fromPrice * (1 + ti * 0.28);
    MEALS.slice(0, between(r, 1, 3)).forEach((meal, mi) => {
      const refundable = mi > 0 || r() > 0.45;
      const perNight = Math.round((roomBase * meal.mult) / 10) * 10;
      const taxes = Math.round(perNight * (perNight > 7500 ? 0.18 : 0.12));
      out.push({
        id: `${h.id}:${ti}:${mi}`,
        roomName: t.name,
        meal: meal.m,
        bed: t.bed,
        sizeSqft: t.size,
        maxGuests: t.guests,
        refundable,
        freeCancelUntil: refundable ? q.checkIn : undefined,
        perNight: perNight + taxes,
        taxes: taxes * nights * roomsCount,
        total: (perNight + taxes) * nights * roomsCount,
        inclusions: ["Free Wi-Fi", ...meal.inc, ...(ti >= 3 ? ["Lounge access", "Late checkout"] : [])],
        left: r() > 0.6 ? between(r, 1, 5) : undefined,
      });
    });
  });
  return out.sort((a, b) => a.total - b.total);
}

function priceSummaries(list: HotelSummary[], q: HotelSearch) {
  return list.map((h) => {
    const rooms = roomsFor(h, q);
    const cheapest = rooms[0];
    return { ...h, fromPrice: cheapest.perNight, totalFrom: cheapest.total };
  });
}

export const mockHotels: HotelProvider = {
  name: "MOCK",
  async search(q) {
    if (!CITY_BY_CODE[q.city]) throw new SupplierError("We don't have hotels for that city yet", "BAD_REQUEST");
    let list = priceSummaries(hotelsForCity(q.city), q);
    if (q.stars?.length) list = list.filter((h) => q.stars!.includes(h.stars));
    return list;
  },
  async detail(id, q) {
    const cityCode = id.split("-")[0];
    const h = hotelsForCity(cityCode).find((x) => x.id === id);
    if (!h) return null;
    const rooms = roomsFor(h, q);
    const r = rng(`detail-${id}`);
    const city = CITY_BY_CODE[cityCode];
    const d: HotelDetail = {
      ...h,
      fromPrice: rooms[0].perNight,
      totalFrom: rooms[0].total,
      description: `${h.name} is a ${h.stars}-star ${h.propertyType.toLowerCase()} in ${h.area}, ${city.name}. Guests love the ${pick(r, ["warm service", "spotless rooms", "location", "breakfast spread", "quiet rooms"])} and the ${pick(r, ["rooftop views", "pool", "easy access to the city", "spa", "garden courtyard"])}. Rooms come with air-conditioning, a work desk, a rain shower and fast Wi-Fi.`,
      checkInTime: "2:00 PM",
      checkOutTime: "12:00 PM",
      policies: [
        "Government-issued photo ID is required at check-in for every adult.",
        "Unmarried couples are welcome." + (r() > 0.5 ? "" : " Local IDs may not be accepted."),
        "Pets are not allowed.",
        "Early check-in and late check-out depend on availability.",
      ],
      rooms,
      gallery: [h.art, (h.art + 3) % 16, (h.art + 7) % 16, (h.art + 11) % 16, (h.art + 5) % 16],
    };
    return d;
  },
  async inCity(hotelId, city) {
    return hotelId.startsWith(`${city}-`);
  },
  async review(hotelId, optionId, q) {
    if (!hotelId.startsWith(`${q.city}-`)) throw new SupplierError("This room is no longer available.", "ROOM_UNAVAILABLE");
    const d = await this.detail(hotelId, q);
    const room = d?.rooms.find((x) => x.id === optionId);
    if (!d || !room) throw new SupplierError("This room is no longer available.", "ROOM_UNAVAILABLE");
    const { rooms, gallery, description, policies, checkInTime, checkOutTime, ...hotel } = d;
    void rooms; void gallery; void description; void policies; void checkInTime; void checkOutTime;
    return {
      supplierRef: `TJH${Math.floor(rng(optionId + q.checkIn)() * 9e10 + 1e10)}`,
      hotel,
      room,
      total: room.total,
      priceChanged: false,
      cancellation: room.refundable
        ? `Free cancellation until 24 hours before check-in. After that, the first night is charged.`
        : "Non-refundable. No refund on cancellation or no-show.",
      penalties: mockPenalties(room.refundable, q.checkIn, room.perNight, room.total),
      ...(room.refundable && freeUntil(q.checkIn) > Date.now() ? { holdAllowed: true, holdUntil: new Date(freeUntil(q.checkIn)).toISOString() } : {}),
    };
  },
  async hold(req): Promise<BookResult> {
    return { ok: true, supplierRef: req.supplierRef, status: "PENDING", confirmationNo: req.supplierRef, message: "Room on hold" };
  },
  async book(req): Promise<BookResult> {
    const r = rng(req.supplierRef);
    return { ok: true, supplierRef: req.supplierRef, status: "CONFIRMED", confirmationNo: `HC${Math.floor(r() * 9e7 + 1e7)}` };
  },
  async cancelQuote(_ref, ctx) {
    const pen = (ctx.itinerary as { penalties?: HotelPenalty[] } | undefined)?.penalties;
    const charges = hotelPenaltyAt(pen, ctx.paid) ?? ctx.paid;
    return { charges, refund: Math.max(0, ctx.paid - charges) };
  },
  async cancel() {
    return { ok: true, message: "Cancelled in sandbox" };
  },
  async status(ref) {
    return { ok: true, supplierRef: ref, status: "CONFIRMED", confirmationNo: ref };
  },
};

const freeUntil = (checkIn: string) => Date.parse(`${checkIn}T14:00:00+05:30`) - 24 * 3600_000;

/** Sandbox rules: free until 24 hours before check-in (14:00 IST), then the first night; non-refundable keeps all. */
function mockPenalties(refundable: boolean, checkIn: string, perNight: number, total: number): HotelPenalty[] {
  if (!refundable) return [{ amount: total }];
  const cutoff = freeUntil(checkIn);
  return [
    { to: cutoff, amount: 0 },
    { from: cutoff, amount: perNight },
  ];
}
