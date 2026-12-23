import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, FileText } from "lucide-react";
import { getBooking } from "@/lib/booking/service";
import { canAccessBooking } from "@/app/actions/booking";
import type { Itinerary, SelectedAddon, Traveller } from "@/lib/booking/types";
import { LogoImage } from "@/components/logo";
import { FlightTicket } from "@/components/booking/flight-ticket";
import { PrintButton } from "@/components/booking/print-button";
import { EmptyState, LinkButton } from "@/components/ui";
import { fmtDate, safeJson } from "@/lib/format";
import { BRAND } from "@/lib/brand";
import { getSettings } from "@/lib/pricing";

export const metadata: Metadata = { title: "E-ticket", robots: { index: false } };

const DOC: Record<string, string> = { HOTEL: "Hotel voucher", CAB: "Cab booking", INSURANCE: "Insurance booking" };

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
  const s = await getSettings();
  const phone = s["brand.supportPhone"];
  const email = s["brand.supportEmail"];

  return (
    <div className="bg-ink-100/60 py-6 sm:py-10">
      <style>{`
        @media print {
          ${it.kind === "FLIGHT" ? "" : "@page { size: A4; margin: 12mm; }"}
          html, body { background: #fff !important; }
          /* Only the ticket is laid out, so the rest of the page can't add blank sheets. */
          body *:not(#ticket, #ticket *, :has(#ticket)) { display: none !important; }
          body *:has(#ticket) { display: block !important; margin: 0 !important; padding: 0 !important; max-width: none !important; min-height: 0 !important; background: #fff !important; }
          #ticket { margin: 0; border-radius: 0 !important; border: 0 !important; box-shadow: none !important; }
          #ticket.voucher { padding: 0 !important; }
        }
      `}</style>
      <div className="mx-auto max-w-[860px] px-4">
        <div className="no-print mb-4 flex items-center justify-between gap-3">
          <Link href={`/booking/${b.id}`} className="inline-flex h-11 items-center gap-1.5 text-sm font-semibold text-ink-600 hover:text-brand-700">
            <ArrowLeft className="h-4 w-4" /> Back to booking
          </Link>
          <PrintButton />
        </div>

        {it.kind === "FLIGHT" ? (
          <FlightTicket bookingRef={b.ref} pnr={b.pnr} ticketNumbers={b.ticketNumbers} it={it} travellers={travellers} addons={safeJson<SelectedAddon[]>(b.addons, [])} phone={phone} email={email} />
        ) : (
          <article id="ticket" className="voucher rounded-2xl border border-ink-200 bg-white p-6 text-[13px] leading-relaxed text-ink-800 shadow-soft sm:p-10">
            <header className="flex flex-wrap items-start justify-between gap-4 border-b border-ink-100 pb-5">
              <div>
                <LogoImage className="h-8 w-auto" />
                <p className="mt-2 text-xs text-ink-500">{BRAND.address.join(", ")}</p>
              </div>
              <div className="text-right">
                <p className="text-lg font-extrabold text-ink-900">{DOC[b.product]}</p>
                <p className="text-xs text-ink-500">Booking ref <span className="font-mono font-bold text-ink-800">{b.ref}</span></p>
                {b.pnr && <p className="text-xs text-ink-500">Confirmation no. <span className="font-mono text-base font-bold text-ink-900">{b.pnr}</span></p>}
              </div>
            </header>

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
                    <tr><th className="py-1.5 font-semibold">Name</th></tr>
                  </thead>
                  <tbody>
                    {travellers.map((t, i) => (
                      <tr key={i} className="border-t border-ink-100">
                        <td className="py-2 font-semibold text-ink-900">{t.title} {t.firstName} {t.lastName}{t.type !== "ADULT" ? <span className="ml-1 text-xs font-normal text-ink-500">({t.type.toLowerCase()})</span> : null}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            )}

            <footer className="mt-6 border-t border-ink-100 pt-4 text-xs text-ink-500">
              Booked through {BRAND.name}. Help: {phone} ({BRAND.hoursShort}) · {email}. Quote booking ref {b.ref}.
            </footer>
          </article>
        )}
      </div>
    </div>
  );
}
