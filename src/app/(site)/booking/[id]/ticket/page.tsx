import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, FileText } from "lucide-react";
import { getBooking } from "@/lib/booking/service";
import { canAccessBooking } from "@/app/actions/booking";
import type { Itinerary, SelectedAddon, Traveller } from "@/lib/booking/types";
import { LogoImage } from "@/components/logo";
import { PrintButton } from "@/components/booking/print-button";
import { AirlineLogo, EmptyState, LinkButton } from "@/components/ui";
import { fmtDate, fmtTime, minutesToDuration, safeJson, terminalName } from "@/lib/format";
import { BRAND } from "@/lib/brand";
import { getSettings } from "@/lib/pricing";
import { checkinUrl } from "@/lib/booking/checkin";

export const metadata: Metadata = { title: "E-ticket", robots: { index: false } };

const DOC: Record<string, string> = { FLIGHT: "E-ticket", HOTEL: "Hotel voucher", CAB: "Cab booking", INSURANCE: "Insurance booking" };
const day = (iso: string) => fmtDate(iso.slice(0, 10), { weekday: "short", day: "numeric", month: "short", year: "numeric" });

/** A printable ticket or voucher (Print, or Save as PDF from the print dialog). */
export default async function TicketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = await getBooking(id);
  if (!b || !(await canAccessBooking(b))) notFound();
  if (b.status !== "CONFIRMED") {
    return (
      <div className="container-page py-16">
        <EmptyState icon={<FileText className="h-6 w-6" />} title="Ticket not ready yet" body="Your ticket appears here as soon as the booking is confirmed." action={<LinkButton href={`/booking/${b.id}`} variant="secondary">Back to booking</LinkButton>} />
      </div>
    );
  }
  const it = safeJson<Itinerary | null>(b.itinerary, null);
  if (!it) notFound();
  const travellers = safeJson<Traveller[]>(b.travellers, []);
  const addons = safeJson<SelectedAddon[]>(b.addons, []);
  const tickets = (b.ticketNumbers ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const s = await getSettings();
  const phone = s["brand.supportPhone"];
  const email = s["brand.supportEmail"];

  return (
    <div className="bg-ink-100/60 py-6 sm:py-10">
      <style>{`
        @media print {
          @page { size: A4; margin: 12mm; }
          html, body { background: #fff !important; }
          body * { visibility: hidden !important; }
          #ticket, #ticket * { visibility: visible !important; }
          #ticket { position: absolute; left: 0; top: 0; width: 100%; margin: 0; box-shadow: none !important; border: 0 !important; border-radius: 0 !important; padding: 0 !important; }
          .no-print { display: none !important; }
        }
      `}</style>
      <div className="mx-auto max-w-[860px] px-4">
        <div className="no-print mb-4 flex items-center justify-between gap-3">
          <Link href={`/booking/${b.id}`} className="inline-flex h-11 items-center gap-1.5 text-sm font-semibold text-ink-600 hover:text-brand-700">
            <ArrowLeft className="h-4 w-4" /> Back to booking
          </Link>
          <PrintButton />
        </div>

        <article id="ticket" className="rounded-2xl border border-ink-200 bg-white p-6 text-[13px] leading-relaxed text-ink-800 shadow-soft sm:p-10">
          <header className="flex flex-wrap items-start justify-between gap-4 border-b border-ink-100 pb-5">
            <div>
              <LogoImage className="h-8 w-auto" />
              <p className="mt-2 text-xs text-ink-500">{BRAND.address.join(", ")}</p>
            </div>
            <div className="text-right">
              <p className="text-lg font-extrabold text-ink-900">{DOC[b.product]}</p>
              <p className="text-xs text-ink-500">Booking ref <span className="font-mono font-bold text-ink-800">{b.ref}</span></p>
              {b.pnr && <p className="text-xs text-ink-500">{b.product === "FLIGHT" ? "Airline PNR" : "Confirmation no."} <span className="font-mono text-base font-bold text-ink-900">{b.pnr}</span></p>}
            </div>
          </header>

          {it.kind === "FLIGHT" && (
            <section className="mt-5">
              {[it.option].map((o) => (
                <div key={o.id} className="space-y-3">
                  {o.segments.map((seg) => (
                    <div key={seg.id} className="rounded-xl border border-ink-100 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-500">
                        <span className="flex items-center gap-2 font-semibold text-ink-800"><AirlineLogo code={seg.airline} size={24} className="rounded-md" /> {seg.airlineName} {seg.airline}-{seg.flightNo}</span>
                        <span>{it.fare.cabin} · {it.fare.fareType}{seg.aircraft ? ` · ${seg.aircraft}` : ""}</span>
                      </div>
                      <div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                        <div>
                          <p className="text-2xl font-extrabold text-ink-900">{fmtTime(seg.depart)}</p>
                          <p className="font-semibold">{seg.fromCity} ({seg.from}){terminalName(seg.fromTerminal) ? ` · T${terminalName(seg.fromTerminal)}` : ""}</p>
                          <p className="text-xs text-ink-500">{day(seg.depart)}</p>
                        </div>
                        <p className="text-center text-xs text-ink-500">{minutesToDuration(seg.durationMin)}</p>
                        <div className="text-right">
                          <p className="text-2xl font-extrabold text-ink-900">{fmtTime(seg.arrive)}</p>
                          <p className="font-semibold">{seg.toCity} ({seg.to}){terminalName(seg.toTerminal) ? ` · T${terminalName(seg.toTerminal)}` : ""}</p>
                          <p className="text-xs text-ink-500">{day(seg.arrive)}</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ))}
              <p className="mt-3 text-xs text-ink-500">Baggage: cabin {it.fare.cabinBaggage || "as per airline"}, check-in {it.fare.checkinBaggage || "as per airline"} per adult.</p>
            </section>
          )}

          {it.kind === "HOTEL" && (
            <section className="mt-5 rounded-xl border border-ink-100 p-4">
              <p className="text-lg font-bold text-ink-900">{it.hotel.name}</p>
              <p className="text-ink-600">{it.hotel.address}</p>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <div><p className="text-xs text-ink-500">Check-in</p><p className="font-semibold">{fmtDate(it.search.checkIn, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}</p></div>
                <div><p className="text-xs text-ink-500">Check-out</p><p className="font-semibold">{fmtDate(it.search.checkOut, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}</p></div>
                <div><p className="text-xs text-ink-500">Room</p><p className="font-semibold">{it.search.rooms.length} × {it.room.roomName}</p><p className="text-xs text-ink-500">{it.room.meal}</p></div>
              </div>
              <p className="mt-3 text-xs text-ink-500">Cancellation: {it.cancellation}</p>
            </section>
          )}

          {it.kind === "CAB" && (
            <section className="mt-5 rounded-xl border border-ink-100 p-4">
              <p className="text-lg font-bold text-ink-900">{b.title}</p>
              <p className="text-ink-600">{b.subtitle}</p>
              <p className="mt-2">Pick-up: <span className="font-semibold">{it.search.from}</span> · {fmtDate(it.search.date, { weekday: "short", day: "numeric", month: "short", year: "numeric" })} at {it.search.time}</p>
              {it.search.to && <p>Drop: <span className="font-semibold">{it.search.to}</span></p>}
              <p className="mt-2 text-xs text-ink-500">Driver details are sent before pick-up.</p>
            </section>
          )}

          {it.kind === "INSURANCE" && (
            <section className="mt-5 rounded-xl border border-ink-100 p-4">
              <p className="text-lg font-bold text-ink-900">{b.title}</p>
              <p className="text-ink-600">{b.subtitle}</p>
            </section>
          )}

          {travellers.length > 0 && (
            <section className="mt-6">
              <p className="text-xs font-bold uppercase tracking-wider text-ink-400">{it.kind === "HOTEL" ? "Guests" : "Travellers"}</p>
              <table className="mt-2 w-full text-left">
                <thead className="text-xs text-ink-500">
                  <tr><th className="py-1.5 font-semibold">Name</th>{it.kind === "FLIGHT" && <><th className="py-1.5 font-semibold">Ticket no.</th><th className="py-1.5 font-semibold">Seat</th><th className="py-1.5 font-semibold">Extras</th></>}</tr>
                </thead>
                <tbody>
                  {travellers.map((t, i) => {
                    const mine = addons.filter((a) => a.traveller === i);
                    const seats = mine.filter((a) => a.type === "seat").map((a) => a.label.replace(/^Seat /, ""));
                    const extras = mine.filter((a) => a.type !== "seat").map((a) => a.label);
                    return (
                      <tr key={i} className="border-t border-ink-100">
                        <td className="py-2 font-semibold text-ink-900">{t.title} {t.firstName} {t.lastName}{t.type !== "ADULT" ? <span className="ml-1 text-xs font-normal text-ink-500">({t.type.toLowerCase()})</span> : null}</td>
                        {it.kind === "FLIGHT" && (
                          <>
                            <td className="py-2 font-mono">{t.type === "INFANT" ? "—" : tickets[travellers.slice(0, i).filter((x) => x.type !== "INFANT").length] ?? "Issued with PNR"}</td>
                            <td className="py-2">{seats.join(", ") || "At check-in"}</td>
                            <td className="py-2 text-xs">{extras.join(", ") || "—"}</td>
                          </>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </section>
          )}

          {it.kind === "FLIGHT" && (
            <section className="mt-6 rounded-xl bg-ink-50 p-4 text-xs text-ink-600">
              <p className="font-bold text-ink-800">Before you fly</p>
              <ul className="mt-1.5 list-disc space-y-1 pl-4">
                <li>Carry a government photo ID (passport for international flights) matching the name on this ticket.</li>
                <li>Check in online: {checkinUrl(it.option.segments[0]?.airline ?? "") ? <span className="font-semibold">{checkinUrl(it.option.segments[0].airline)}</span> : "on the airline's website or app"}, usually from 48 hours before departure. Use PNR {b.pnr ?? "on this ticket"}.</li>
                <li>Reach the airport at least 2 hours before domestic and 3 hours before international departures.</li>
              </ul>
            </section>
          )}

          <footer className="mt-6 border-t border-ink-100 pt-4 text-xs text-ink-500">
            Booked through {BRAND.name}. Help: {phone} ({BRAND.hoursShort}) · {email}. Quote booking ref {b.ref}.
          </footer>
        </article>
      </div>
    </div>
  );
}
