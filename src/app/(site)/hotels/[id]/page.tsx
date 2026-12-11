import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarDays, Clock, MapPin, ShieldCheck, Sparkles, Users, Info } from "lucide-react";
import { Picture } from "@/components/art";
import { RatingPill, Stars } from "@/components/ui";
import { AmenityIcon } from "@/components/hotels/amenity-icon";
import { RoomList, type PricedRoom } from "@/components/hotels/room-list";
import { hotels } from "@/lib/providers";
import { CITY_BY_CODE } from "@/lib/providers/mock/data";
import { hotelSearchUrl, parseHotelSearch } from "@/lib/search-params";
import { priceList } from "@/lib/pricing";
import { currentActor } from "@/app/actions/booking";
import { fmtDate, money, nightsBetween } from "@/lib/format";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

async function load({ params, searchParams }: Props) {
  const { id: raw } = await params;
  const id = decodeURIComponent(raw);
  const sp = await searchParams;
  const q = parseHotelSearch(sp) ?? parseHotelSearch({ ...sp, city: id.split("-")[0] });
  if (!q) return null;
  const h = await hotels().detail(id, q).catch(() => null);
  return h ? { h, q } : null;
}

export async function generateMetadata(p: Props): Promise<Metadata> {
  const d = await load(p);
  return { title: d ? `${d.h.name}, ${d.h.city}` : "Hotel" };
}

export default async function HotelDetailPage(p: Props) {
  const d = await load(p);
  if (!d) notFound();
  const { h, q } = d;
  const nights = nightsBetween(q.checkIn, q.checkOut);
  const roomsCount = q.rooms.length;
  const guests = q.rooms.reduce((a, r) => a + r.adults + r.children, 0);
  const actor = await currentActor();
  const totals = await priceList(
    h.rooms,
    (r) => r.total,
    () => ({ product: "HOTEL", channel: actor.channel, companyId: actor.companyId, city: q.city, stars: h.stars }),
  );
  const rooms: PricedRoom[] = h.rooms.map((room, i) => ({ room, total: totals[i], perNight: Math.round(totals[i] / nights / roomsCount) }));
  const from = Math.min(...rooms.map((r) => r.perNight));
  const gallery = h.gallery.length ? h.gallery : [h.art];
  const cityName = CITY_BY_CODE[q.city]?.name ?? h.city;
  const highlights = [
    h.tags.includes("Free cancellation") && { icon: ShieldCheck, t: "Free cancellation on select rooms" },
    h.rating >= 4.3 && { icon: Sparkles, t: `Rated ${h.rating.toFixed(1)}/5 by ${h.reviews.toLocaleString("en-IN")} guests` },
    { icon: MapPin, t: `In ${h.area}, one of ${cityName}'s favourite neighbourhoods` },
    h.tags.includes("Breakfast included") && { icon: Clock, t: "Breakfast available with most rooms" },
  ].filter(Boolean) as { icon: typeof MapPin; t: string }[];

  return (
    <div className="min-h-dvh bg-ink-50 pb-28 lg:pb-16">
      <div className="container-page pt-5">
        <Link href={hotelSearchUrl(q)} className="inline-flex h-10 items-center gap-1.5 rounded-lg text-sm font-semibold text-ink-600 hover:text-brand-700">
          <ArrowLeft className="h-4 w-4" /> All stays in {cityName}
        </Link>

        {/* Gallery: swipeable strip on mobile, mosaic on desktop (one set of SVGs so gradient ids stay visible) */}
        <div className="-mx-4 mt-3 flex snap-x snap-mandatory gap-2 overflow-x-auto px-4 scrollbar-none md:mx-0 md:grid md:h-[420px] md:grid-cols-4 md:grid-rows-2 md:overflow-hidden md:rounded-3xl md:px-0">
          {gallery.slice(0, 5).map((v, i) => (
            <Picture
              key={i}
              src={i === 0 ? h.image : undefined}
              variant={v}
              alt={`${h.name} photo ${i + 1}`}
              className={`h-56 w-[85%] shrink-0 snap-center rounded-2xl md:h-auto md:w-auto md:rounded-none ${i === 0 ? "md:col-span-2 md:row-span-2" : ""}`}
            />
          ))}
        </div>

        <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_340px]">
          <div className="min-w-0 space-y-6">
            {/* Header */}
            <section className="rounded-2xl border border-ink-100 bg-white p-5 shadow-soft sm:p-6">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-ink-500">
                <Stars n={h.stars} />
                <span className="rounded-full bg-ink-100 px-2 py-0.5 text-ink-700">{h.propertyType}</span>
              </div>
              <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-ink-900 sm:text-3xl">{h.name}</h1>
              <p className="mt-1.5 flex items-start gap-1.5 text-sm text-ink-500">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0" /> {h.address}
              </p>
              <div className="mt-3">
                <RatingPill rating={h.rating} reviews={h.reviews} />
              </div>
              {highlights.length > 0 && (
                <ul className="mt-5 grid gap-3 sm:grid-cols-2">
                  {highlights.map(({ icon: I, t }) => (
                    <li key={t} className="flex items-start gap-3 rounded-xl bg-ink-50 p-3 text-sm text-ink-700">
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-white text-brand-600 shadow-sm">
                        <I className="h-4 w-4" />
                      </span>
                      <span className="pt-1.5">{t}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* About */}
            <section className="rounded-2xl border border-ink-100 bg-white p-5 shadow-soft sm:p-6">
              <h2 className="text-lg font-bold text-ink-900">About this stay</h2>
              <p className="mt-2 leading-relaxed text-ink-600">{h.description}</p>
              <h3 className="mt-6 text-sm font-bold uppercase tracking-wide text-ink-500">Amenities</h3>
              <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {h.amenities.map((a) => (
                  <li key={a} className="flex items-center gap-2.5 text-sm text-ink-700">
                    <span className="grid h-9 w-9 place-items-center rounded-xl bg-brand-50 text-brand-600">
                      <AmenityIcon name={a} />
                    </span>
                    {a}
                  </li>
                ))}
              </ul>
            </section>

            {/* Rooms */}
            <section id="rooms" className="scroll-mt-24">
              <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h2 className="text-xl font-extrabold tracking-tight text-ink-900">Choose your room</h2>
                  <p className="text-sm text-ink-500">
                    {fmtDate(q.checkIn)} – {fmtDate(q.checkOut)} · {nights} night{nights > 1 ? "s" : ""} · {roomsCount} room{roomsCount > 1 ? "s" : ""} · {guests} guest
                    {guests > 1 ? "s" : ""} · prices incl. taxes
                  </p>
                </div>
              </div>
              <RoomList rooms={rooms} hotelId={h.id} searchJson={JSON.stringify(q)} nights={nights} roomsCount={roomsCount} art={h.art} />
            </section>

            {/* Policies */}
            <section className="rounded-2xl border border-ink-100 bg-white p-5 shadow-soft sm:p-6">
              <h2 className="text-lg font-bold text-ink-900">House rules & policies</h2>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-ink-50 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">Check-in</p>
                  <p className="mt-1 text-lg font-bold text-ink-900">From {h.checkInTime}</p>
                </div>
                <div className="rounded-xl bg-ink-50 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">Check-out</p>
                  <p className="mt-1 text-lg font-bold text-ink-900">Until {h.checkOutTime}</p>
                </div>
              </div>
              <ul className="mt-4 space-y-2.5">
                {h.policies.map((pol) => (
                  <li key={pol} className="flex items-start gap-2.5 text-sm text-ink-600">
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-ink-400" /> {pol}
                  </li>
                ))}
              </ul>
            </section>
          </div>

          {/* Desktop price card */}
          <aside className="hidden lg:block">
            <div className="sticky top-24 rounded-2xl border border-ink-100 bg-white p-5 shadow-soft">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">Rooms from</p>
              <p className="mt-1 text-3xl font-extrabold tracking-tight text-ink-900 tabular">
                {money(from)} <span className="text-sm font-medium text-ink-500">/ night</span>
              </p>
              <p className="text-xs text-ink-500">incl. taxes</p>
              <dl className="mt-4 space-y-2.5 rounded-xl bg-ink-50 p-4 text-sm">
                <div className="flex items-center gap-2.5 text-ink-700">
                  <CalendarDays className="h-4 w-4 text-ink-400" />
                  <dt className="sr-only">Dates</dt>
                  <dd>
                    {fmtDate(q.checkIn)} – {fmtDate(q.checkOut)}
                  </dd>
                </div>
                <div className="flex items-center gap-2.5 text-ink-700">
                  <Users className="h-4 w-4 text-ink-400" />
                  <dt className="sr-only">Guests</dt>
                  <dd>
                    {guests} guest{guests > 1 ? "s" : ""}, {roomsCount} room{roomsCount > 1 ? "s" : ""}
                  </dd>
                </div>
              </dl>
              <a href="#rooms" className="mt-4 flex h-12 w-full items-center justify-center rounded-xl bg-brand-600 font-semibold text-white shadow-glow transition hover:bg-brand-700">
                Select a room
              </a>
              <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-ink-500">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" /> No booking fees hidden at the end
              </p>
            </div>
          </aside>
        </div>
      </div>

      {/* Mobile sticky bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-ink-100 bg-white/95 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_rgb(19_23_47/0.08)] backdrop-blur lg:hidden">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs text-ink-500">Rooms from</p>
            <p className="text-lg font-extrabold text-ink-900 tabular">
              {money(from)} <span className="text-xs font-medium text-ink-500">/ night</span>
            </p>
          </div>
          <a href="#rooms" className="flex h-12 items-center justify-center rounded-xl bg-brand-600 px-6 font-semibold text-white shadow-glow">
            Select a room
          </a>
        </div>
      </div>
    </div>
  );
}
