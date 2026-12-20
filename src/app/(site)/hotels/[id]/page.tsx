import { forCustomer } from "@/lib/site/customer-text";
import { currentVisitor } from "@/lib/search/limit";
import { AboutStay } from "@/components/hotels/about-stay";
import { HotelGallery } from "@/components/hotels/hotel-gallery";
import type { Metadata } from "next";
import { cache } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarDays, Clock, MapPin, ShieldCheck, Sparkles, Users, Info, X } from "lucide-react";
import { Picture } from "@/components/art";
import { RatingPill, Stars } from "@/components/ui";
import { AmenityIcon } from "@/components/hotels/amenity-icon";
import { isNegativeTrait } from "@/lib/hotels/text";
import { RoomList, type PricedRoom } from "@/components/hotels/room-list";
import { hotelDetail } from "@/lib/search/hotels";
import { SupplierError, type HotelSearch } from "@/lib/providers/types";
import { CITY_BY_CODE } from "@/lib/providers/mock/data";
import { hotelSearchUrl, parseHotelSearch } from "@/lib/search-params";
import { priceList } from "@/lib/pricing";
import { currentActor } from "@/app/actions/booking";
import { fmtDate, money, nightsBetween } from "@/lib/format";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

// Our own friendly SupplierError messages; anything else (TripJack's raw text, timeouts) gets a plain sentence.
const FRIENDLY = new Set(["WARMING", "NO_REVIEW_HASH", "ROOM_EXPIRED", "SEARCH_LIMIT"]);

// Cached per request (page + metadata) and for a few minutes across requests (search-cache), so going
// back and forth between hotels doesn't re-price every time.
const getDetail = cache(async (id: string, qKey: string) => {
  const q = JSON.parse(qKey) as HotelSearch;
  try {
    const { value: h } = await hotelDetail(id, q, await currentVisitor());
    return h ? { h } : { missing: true as const };
  } catch (e) {
    const err = e as Partial<SupplierError> & Error;
    console.error("[hotel-detail]", id, err?.code ?? "", err?.message ?? e);
    const message = err instanceof SupplierError && FRIENDLY.has(err.code) ? forCustomer(err.message) : "We couldn't get room prices for this hotel just now. Please try again in a minute.";
    return { error: message };
  }
});

async function load({ params, searchParams }: Props) {
  const { id: raw } = await params;
  let id = raw;
  try {
    id = decodeURIComponent(raw);
  } catch {}
  const sp = await searchParams;
  const q = parseHotelSearch(sp) ?? parseHotelSearch({ ...sp, city: id.split("-")[0] });
  if (!q) return null;
  const r = await getDetail(id, JSON.stringify(q));
  if ("missing" in r) return null;
  return { ...r, q };
}

export async function generateMetadata(p: Props): Promise<Metadata> {
  const d = await load(p);
  return { title: d && "h" in d && d.h ? `${d.h.name}${d.h.city ? `, ${d.h.city}` : ""}` : "Hotel" };
}

function HotelUnavailable({ q, message, retryHref }: { q: HotelSearch; message: string; retryHref: string }) {
  const cityName = CITY_BY_CODE[q.city]?.name ?? q.city;
  return (
    <div className="min-h-dvh bg-ink-50 pb-16">
      <div className="container-page pt-5">
        <Link href={hotelSearchUrl(q)} className="inline-flex h-10 items-center gap-1.5 rounded-lg text-sm font-semibold text-ink-600 hover:text-brand-700">
          <ArrowLeft className="h-4 w-4" /> All stays in {cityName}
        </Link>
        <section className="mx-auto mt-10 max-w-lg rounded-2xl border border-ink-100 bg-white p-6 text-center shadow-soft sm:p-8">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-brand-50 text-brand-600">
            <Info className="h-6 w-6" />
          </span>
          <h1 className="mt-4 text-xl font-extrabold tracking-tight text-ink-900">This hotel isn&apos;t loading right now</h1>
          <p className="mt-2 text-sm leading-relaxed text-ink-600">{message}</p>
          <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
            <a href={retryHref} className="flex h-11 items-center justify-center rounded-xl bg-brand-600 px-5 font-semibold text-white hover:bg-brand-700">
              Try again
            </a>
            <Link href={hotelSearchUrl(q)} className="flex h-11 items-center justify-center rounded-xl border border-ink-200 px-5 font-semibold text-ink-700 hover:border-brand-300">
              See other stays
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}

export default async function HotelDetailPage(p: Props) {
  const d = await load(p);
  if (!d) notFound();
  if (!("h" in d) || !d.h) {
    const { id } = await p.params;
    return <HotelUnavailable q={d.q} message={"error" in d && d.error ? d.error : ""} retryHref={`/hotels/${encodeURIComponent(id)}${hotelSearchUrl(d.q).replace(/^[^?]*/, "")}`} />;
  }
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
  const from = rooms.length ? Math.min(...rooms.map((r) => r.perNight)) : null;
  const amenities = [...new Set(h.amenities.filter(Boolean))].filter((a) => !isNegativeTrait(a));
  const notOffered = [...new Set(h.amenities.filter(Boolean))].filter(isNegativeTrait);
  const policies = [...new Set(h.policies.filter(Boolean))];
  const cityName = CITY_BY_CODE[q.city]?.name ?? h.city;
  const highlights = [
    h.tags.includes("Free cancellation") && { icon: ShieldCheck, t: "Free cancellation on select rooms" },
    h.rating >= 4.3 && { icon: Sparkles, t: `Rated ${h.rating.toFixed(1)}/5 by ${(h.reviews ?? 0).toLocaleString("en-IN")} guests` },
    h.area && h.area !== cityName && { icon: MapPin, t: `In ${h.area}, ${cityName}` },
    h.tags.includes("Breakfast included") && { icon: Clock, t: "Breakfast available with most rooms" },
  ].filter(Boolean) as { icon: typeof MapPin; t: string }[];

  return (
    <div className="min-h-dvh bg-ink-50 pb-28 lg:pb-16">
      <div className="container-page pt-5">
        <Link href={hotelSearchUrl(q)} className="inline-flex h-10 items-center gap-1.5 rounded-lg text-sm font-semibold text-ink-600 hover:text-brand-700">
          <ArrowLeft className="h-4 w-4" /> All stays in {cityName}
        </Link>

        <HotelGallery photos={h.photos ?? (h.image ? [{ url: h.image, thumb: h.image }] : [])} name={h.name} art={h.art} fallback={h.gallery} />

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
              {h.about ? (
                <AboutStay about={h.about} />
              ) : (
                <p className="mt-2 leading-relaxed text-ink-600">{h.description || `${h.name} is in ${h.area || cityName}. Pick a room below to see what's included.`}</p>
              )}
              {amenities.length > 0 && <h3 className="mt-6 text-sm font-bold uppercase tracking-wide text-ink-500">Amenities</h3>}
              <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {amenities.map((a) => (
                  <li key={a} className="flex items-center gap-2.5 text-sm text-ink-700">
                    <span className="grid h-9 w-9 place-items-center rounded-xl bg-brand-50 text-brand-600">
                      <AmenityIcon name={a} />
                    </span>
                    {a}
                  </li>
                ))}
              </ul>
              {notOffered.length > 0 && (
                <>
                  <h3 className="mt-6 text-sm font-bold uppercase tracking-wide text-ink-500">Not available here</h3>
                  <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-ink-500">
                    {notOffered.map((a) => (
                      <li key={a} className="flex items-center gap-1.5">
                        <X className="h-3.5 w-3.5 text-ink-400" aria-hidden /> {a.replace(/^\s*(no|not|without)\s+/i, "").replace(/^\w/, (c) => c.toUpperCase())}
                      </li>
                    ))}
                  </ul>
                </>
              )}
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
              {rooms.length ? (
                <RoomList rooms={rooms} hotelId={h.id} searchJson={JSON.stringify(q)} nights={nights} roomsCount={roomsCount} art={h.art} />
              ) : (
                <div className="rounded-2xl border border-ink-100 bg-white p-6 text-center shadow-soft">
                  <p className="font-bold text-ink-900">No rooms are available for these dates</p>
                  <p className="mt-1 text-sm text-ink-500">Try different dates or fewer rooms, or look at other stays in {cityName}.</p>
                  <Link href={hotelSearchUrl(q)} className="mt-4 inline-flex h-11 items-center justify-center rounded-xl bg-brand-600 px-5 font-semibold text-white hover:bg-brand-700">
                    See other stays
                  </Link>
                </div>
              )}
            </section>

            {/* Policies */}
            {(h.checkInTime || h.checkOutTime || policies.length > 0) && (
              <section className="rounded-2xl border border-ink-100 bg-white p-5 shadow-soft sm:p-6">
                <h2 className="text-lg font-bold text-ink-900">House rules & policies</h2>
                {(h.checkInTime || h.checkOutTime) && (
                  <div className="mt-4 grid grid-cols-2 gap-3">
                    {h.checkInTime && (
                      <div className="rounded-xl bg-ink-50 p-4">
                        <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">Check-in</p>
                        <p className="mt-1 text-lg font-bold text-ink-900">From {h.checkInTime}</p>
                      </div>
                    )}
                    {h.checkOutTime && (
                      <div className="rounded-xl bg-ink-50 p-4">
                        <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">Check-out</p>
                        <p className="mt-1 text-lg font-bold text-ink-900">Until {h.checkOutTime}</p>
                      </div>
                    )}
                  </div>
                )}
                <ul className="mt-4 space-y-2.5">
                  {policies.map((pol) => (
                    <li key={pol} className="flex items-start gap-2.5 text-sm text-ink-600">
                      <Info className="mt-0.5 h-4 w-4 shrink-0 text-ink-400" /> {pol}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>

          {/* Desktop price card */}
          <aside className="hidden lg:block">
            <div className="sticky top-24 rounded-2xl border border-ink-100 bg-white p-5 shadow-soft">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">{from !== null ? "Rooms from" : "Availability"}</p>
              {from !== null ? (
                <>
                  <p className="mt-1 text-3xl font-extrabold tracking-tight text-ink-900 tabular">
                    {money(from)} <span className="text-sm font-medium text-ink-500">/ night</span>
                  </p>
                  <p className="text-xs text-ink-500">incl. taxes</p>
                </>
              ) : (
                <p className="mt-1 text-lg font-bold text-ink-900">No rooms for these dates</p>
              )}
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
      <div data-bottom-bar className="fixed inset-x-0 bottom-0 z-30 border-t border-ink-100 bg-white/95 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_rgb(19_23_47/0.08)] backdrop-blur lg:hidden">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs text-ink-500">{from !== null ? "Rooms from" : "Availability"}</p>
            <p className="text-lg font-extrabold text-ink-900 tabular">
              {from !== null ? (
                <>
                  {money(from)} <span className="text-xs font-medium text-ink-500">/ night</span>
                </>
              ) : (
                "No rooms for these dates"
              )}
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
