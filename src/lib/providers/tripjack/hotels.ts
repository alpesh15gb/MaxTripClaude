import { tj } from "./client";
import { CITY_BY_CODE } from "../mock/data";
import type { BookResult, HotelDetail, HotelProvider, HotelSearch, HotelSummary, RoomOption } from "../types";
import { SupplierError } from "../types";
import { nightsBetween } from "@/lib/format";

interface TjHotel {
  id: string;
  name: string;
  img?: { url: string }[] | string;
  rt?: number; // star rating
  ad?: { adr?: string; city?: { name?: string }; postalCode?: string };
  gl?: { lt?: string; ln?: string };
  pt?: string;
  fl?: string[]; // facilities
  pops?: { tpc?: number; fc?: string[] }[];
  des?: string;
  ops?: TjOption[];
}
interface TjOption {
  id: string;
  ris: { rc: string; srn?: string; mb?: string; tp: number; tfcs?: { TF?: number; TAF?: number }; adt?: number; chd?: number }[];
  cnp?: { ifra?: boolean; pd?: { fdt?: string; tdt?: string; am?: number }[] };
  ddt?: string;
}

const img = (h: TjHotel) => (Array.isArray(h.img) ? h.img[0]?.url : typeof h.img === "string" ? h.img : undefined);

function mapSummary(h: TjHotel, q: HotelSearch): HotelSummary {
  const nights = nightsBetween(q.checkIn, q.checkOut);
  const total = h.pops?.[0]?.tpc ?? 0;
  return {
    id: h.id,
    name: h.name,
    stars: Math.round(h.rt ?? 3),
    rating: 0,
    reviews: 0,
    area: h.ad?.adr?.split(",").slice(-2, -1)[0]?.trim() || h.ad?.city?.name || "",
    city: h.ad?.city?.name || CITY_BY_CODE[q.city]?.name || "",
    address: h.ad?.adr || "",
    lat: h.gl?.lt ? Number(h.gl.lt) : undefined,
    lng: h.gl?.ln ? Number(h.gl.ln) : undefined,
    image: img(h),
    art: 0,
    amenities: h.fl?.slice(0, 10) ?? [],
    tags: h.pops?.[0]?.fc ?? [],
    fromPrice: Math.round(total / nights),
    totalFrom: total,
    propertyType: h.pt || "Hotel",
  };
}

function mapOption(o: TjOption, nights: number): RoomOption {
  const total = o.ris.reduce((a, r) => a + r.tp, 0);
  const taxes = o.ris.reduce((a, r) => a + (r.tfcs?.TAF ?? 0), 0);
  const first = o.ris[0];
  return {
    id: o.id,
    roomName: first?.rc || first?.srn || "Room",
    meal: first?.mb ? first.mb.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase()) : "Room only",
    bed: first?.srn || "",
    maxGuests: (first?.adt ?? 2) + (first?.chd ?? 0),
    refundable: !!o.cnp?.ifra,
    freeCancelUntil: o.ddt,
    total,
    perNight: Math.round(total / nights),
    taxes,
    inclusions: first?.mb ? [first.mb.replace(/_/g, " ")] : [],
  };
}

const query = (q: HotelSearch) => ({
  checkinDate: q.checkIn,
  checkoutDate: q.checkOut,
  roomInfo: q.rooms.map((r) => ({ numberOfAdults: r.adults, numberOfChild: r.children, childAge: r.childAges ?? [] })),
  searchCriteria: { city: CITY_BY_CODE[q.city]?.tjCityId ?? q.city, nationality: "106", currency: "INR" },
  searchPreferences: { ratings: q.stars?.length ? q.stars : [3, 4, 5], fsc: true },
});

export const tripjackHotels: HotelProvider = {
  name: "TRIPJACK",
  async search(q) {
    const res = await tj<{ searchResult?: { his?: TjHotel[] } }>("/hms/v1/hotel-searchquery-list", { searchQuery: query(q), sync: true });
    return (res.searchResult?.his ?? []).map((h) => mapSummary(h, q));
  },
  async detail(id, q) {
    const res = await tj<{ hotel?: TjHotel }>("/hms/v1/hotelDetail-search", { id });
    const h = res.hotel;
    if (!h) return null;
    const nights = nightsBetween(q.checkIn, q.checkOut);
    const rooms = (h.ops ?? []).map((o) => mapOption(o, nights)).sort((a, b) => a.total - b.total);
    const s = mapSummary(h, q);
    const d: HotelDetail = {
      ...s,
      fromPrice: rooms[0]?.perNight ?? s.fromPrice,
      totalFrom: rooms[0]?.total ?? s.totalFrom,
      description: h.des || "",
      checkInTime: "",
      checkOutTime: "",
      policies: [],
      rooms,
      gallery: [],
    };
    return d;
  },
  async review(hotelId, optionId, q) {
    const res = await tj<{ bookingId: string; hInfo?: TjHotel; alerts?: { oldValue?: number; newValue?: number }[] }>("/hms/v1/hotel-review", { hotelId, optionId });
    const h = res.hInfo;
    const opt = h?.ops?.[0];
    if (!h || !opt) throw new SupplierError("Room no longer available", "ROOM_UNAVAILABLE");
    const nights = nightsBetween(q.checkIn, q.checkOut);
    const room = mapOption(opt, nights);
    const alert = res.alerts?.[0];
    return {
      supplierRef: res.bookingId,
      hotel: mapSummary(h, q),
      room,
      total: room.total,
      priceChanged: !!alert,
      oldTotal: alert?.oldValue,
      cancellation: room.refundable ? `Free cancellation until ${room.freeCancelUntil ?? "the date shown by the hotel"}` : "Non-refundable",
    };
  },
  async book(r): Promise<BookResult> {
    const rooms = (r.extra?.rooms as number) || 1;
    const per = Math.ceil(r.travellers.length / rooms);
    await tj("/oms/v1/hotel/book", {
      bookingId: r.supplierRef,
      type: "HOTEL",
      roomTravellerInfo: Array.from({ length: rooms }, (_, i) => ({
        travellerInfo: r.travellers.slice(i * per, (i + 1) * per).map((t) => ({ ti: t.title, pt: t.type, fN: t.firstName, lN: t.lastName })),
      })),
      deliveryInfo: { emails: [r.contact.email], contacts: [r.contact.phone], code: ["+91"] },
      paymentInfos: [{ amount: r.amount }],
    });
    const d = await tj<{ order: { status: string } }>("/oms/v1/booking-details", { bookingId: r.supplierRef });
    const ok = d.order?.status === "SUCCESS";
    return { ok, supplierRef: r.supplierRef, status: ok ? "CONFIRMED" : "PENDING", confirmationNo: r.supplierRef };
  },
  async cancel(supplierRef) {
    await tj(`/oms/v1/hotel/cancel-booking/${supplierRef}`, {});
    return { ok: true };
  },
};
