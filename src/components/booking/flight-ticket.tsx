import "@fontsource-variable/inter";
import { toSVG } from "bwip-js/node";
import { ArrowLeftRight, ArrowRight, Check, Plane } from "lucide-react";
import { LogoImage } from "@/components/logo";
import { BRAND, altEmailFor } from "@/lib/brand";
import { checkinUrl } from "@/lib/booking/checkin";
import type { Itinerary, SelectedAddon, Traveller } from "@/lib/booking/types";
import { airportLine, barcodeText, flightLabel, flightWays, isInternational, legsByPnr, paxCount, reachBy, readPnrs, seatOn, shortBaggage, ticketDay, ticketFor, tidyBaggage } from "@/lib/booking/ticket";
import { cn, fmtTime, minutesToDuration, terminalLabel } from "@/lib/format";
import { CABIN_LABEL, tripRoute, type FlightSegment } from "@/lib/providers/types";

const NAVY = "text-[#1c2942]";
const ORANGE = "text-[#e8702a]";
const LABEL = "text-[9px] font-bold uppercase tracking-[0.16em] text-[#7b879b]";
const PAX = { ADULT: "Adult", CHILD: "Child", INFANT: "Infant" } as const;

/** Full-page A4 with colours. The heading runs to the paper's edge; a second page gets a normal margin. */
const PRINT = `
@media print {
  @page { size: A4; margin: 10mm 0; }
  @page :first { margin: 0; }
  #ticket { width: 100%; min-height: 296mm; }
  #ticket, #ticket * { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
}`;

const barcode = (text: string) => {
  const opts = { bcid: "pdf417", text, columns: 5, rowmult: 3, scale: 1 }; // columns and rowmult are PDF417's own options
  return `data:image/svg+xml;base64,${Buffer.from(toSVG(opts)).toString("base64")}`;
};

function End({ seg, side }: { seg: FlightSegment; side: "from" | "to" }) {
  const from = side === "from";
  const at = from ? seg.depart : seg.arrive;
  return (
    <div className={cn("min-w-0", !from && "text-right")}>
      <p className={cn("text-[30px] font-extrabold leading-none tracking-tight sm:text-[40px]", NAVY)}>{from ? seg.from : seg.to}</p>
      <p className={cn("mt-2 text-[13px] font-bold", NAVY)}>{from ? seg.fromCity : seg.toCity}</p>
      <p className="text-[10.5px] leading-snug tracking-[-0.01em] text-[#8590a3]">{airportLine(from ? seg.from : seg.to, from ? seg.fromTerminal : seg.toTerminal)}</p>
      <p className={cn("mt-2.5 text-[21px] font-extrabold leading-none sm:text-[24px]", ORANGE)}>{fmtTime(at)}</p>
      <p className={cn("mt-1 text-[12px] font-bold", NAVY)}>{ticketDay(at)}</p>
    </div>
  );
}

function Leg({ seg }: { seg: FlightSegment }) {
  return (
    <div className="grid break-inside-avoid grid-cols-[1fr_auto_1fr] items-start gap-3 px-5 py-5 sm:gap-3 sm:px-7">
      <End seg={seg} side="from" />
      <div className="w-[92px] pt-5 text-center sm:w-[160px]">
        <p className={cn("text-[14px] font-extrabold sm:text-[15px]", NAVY)}>{flightLabel(seg)}</p>
        <p className="text-[11px] text-[#8590a3]">{seg.airlineName}</p>
        <div className={cn("my-1.5 flex items-center gap-2", ORANGE)}>
          <span className="flex-1 border-t-2 border-dashed border-[#cfd5e1]" />
          <Plane className="h-4 w-4 rotate-45" fill="currentColor" strokeWidth={1} />
          <span className="flex-1 border-t-2 border-dashed border-[#cfd5e1]" />
        </div>
        <p className={cn("text-[11px] font-bold", NAVY)}>
          {minutesToDuration(seg.durationMin)} · {seg.techStops ? `${seg.techStops} stop${seg.techStops > 1 ? "s" : ""}` : "Non-stop"}
        </p>
      </div>
      <End seg={seg} side="to" />
    </div>
  );
}

const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

export function FlightTicket({ bookingRef, pnr, ticketNumbers, it, travellers, addons, phone, email }: {
  bookingRef: string;
  pnr: string | null;
  ticketNumbers: string | null;
  it: Extract<Itinerary, { kind: "FLIGHT" }>;
  travellers: Traveller[];
  addons: SelectedAddon[];
  phone: string;
  email: string;
}) {
  const ways = flightWays(it);
  const segs = ways.flat();
  const multi = !!it.search.legs;
  const round = !multi && ways.length > 1;
  const start = ways[0][0];
  const end = ways[0][ways[0].length - 1];
  const airlines = [...new Set(segs.map((s) => s.airlineName))];
  const tickets = (ticketNumbers ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const pnrs = readPnrs(pnr);
  const intl = isInternational(segs);
  const child = travellers.some((t) => t.type !== "ADULT");
  const cabin = tidyBaggage(it.fare.cabinBaggage);
  const checkin = tidyBaggage(it.fare.checkinBaggage);
  const phones = phone === BRAND.phone ? [phone, BRAND.altPhone] : [phone];
  const altEmail = altEmailFor(email);
  const web = [...new Set(segs.map((s) => checkinUrl(s.airline)).filter((u) => u !== null))];
  const Arrow = round ? ArrowLeftRight : ArrowRight;

  const rows = travellers.map((t, i) => {
    const seats = segs.map((s) => seatOn(addons, i, s.id));
    const codes = (t.type === "INFANT" ? [] : legsByPnr(segs, pnrs))
      .map((g) => barcodeText(t, g.segs.map((seg) => ({ seg, seat: seatOn(addons, i, seg.id) })), g.pnr, it.fare.cabin))
      .filter((c) => c !== null);
    return {
      t,
      seats,
      codes,
      ticket: ticketFor(travellers, tickets, i),
      extras: addons.filter((a) => a.traveller === i && a.type !== "seat").map((a) => a.label),
    };
  });
  const seatLines = segs
    .map((s, n) => ({ s, picked: rows.map((r) => r.seats[n]).filter((x) => x !== undefined) }))
    .filter((x) => x.picked.length)
    .map(({ s, picked }) => `${picked.length > 1 ? "Seats" : "Seat"} ${list(picked)}${segs.length > 1 ? ` (${s.from} to ${s.to})` : ""}`);

  const know: React.ReactNode[] = [
    <>Web check-in on the airline&apos;s website{web.length ? <> ({web.map((u) => new URL(u).hostname.replace(/^www\./, "")).join(", ")})</> : null} and keep your boarding pass ready. This e-ticket is not a boarding pass.</>,
    intl
      ? <>Carry each passenger&apos;s passport, and any visa the trip needs. Names must match this ticket.</>
      : <>Carry a valid government photo ID for each passenger{child ? " (for a child, Aadhaar / school ID / birth certificate)" : ""}.</>,
    /^\d+ kg/.test(cabin) ? <>Cabin baggage must not weigh more than {/^\d+ kg/.exec(cabin)![0]}.</> : <>Cabin baggage must stay within the airline&apos;s limit.</>,
    <>Departure terminals may change. Please check with the airline before travel.</>,
    <>All times are local to each city.</>,
    pnrs.length ? <>Use the Airline PNR ({pnrs.map((p) => p.pnr).join(", ")}) for all correspondence directly with the airline.</> : null,
    <>For changes or cancellation within 4 hours of departure, please contact the airline directly.</>,
    <>For any help, call Max Travel on {phone} and quote booking ID {bookingRef}.</>,
  ].filter(Boolean);

  return (
    <article
      id="ticket"
      className="flex flex-col overflow-hidden rounded-2xl bg-white shadow-soft print:overflow-visible print:rounded-none print:shadow-none"
      style={{ fontFamily: '"Inter Variable", ui-sans-serif, system-ui, sans-serif' }}
    >
      <style>{PRINT}</style>

      <header className="px-5 pb-20 pt-8 text-white sm:px-[52px] sm:pt-10" style={{ background: "linear-gradient(122deg, #1c2942 0%, #1c2942 42%, #2c4d73 60%, #935e42 100%)" }}>
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
          <LogoImage light tagline className="h-[46px]" />
          <div className="text-[11px] leading-[1.55] text-white/85 sm:text-right">
            <p>{phones.join(" · ")}</p>
            <p>{[email, altEmail].filter(Boolean).join(" · ")}</p>
            <p>{BRAND.ticketAddress.short}</p>
          </div>
        </div>
        <p className="mt-6 inline-flex items-center gap-1.5 rounded-full bg-[#22c55e] px-3 py-1 text-[10.5px] font-bold uppercase tracking-[0.13em]">
          <Check className="h-3 w-3" strokeWidth={4} /> E-ticket · Confirmed
        </p>
        <h1 className="mt-3.5 flex flex-wrap items-center gap-x-2 text-[24px] font-extrabold leading-tight tracking-tight sm:text-[28px]">
          {multi ? (
            tripRoute(ways.map((w) => ({ from: w[0].fromCity, to: w[w.length - 1].toCity })))
          ) : (
            <>
              {start.fromCity} <Arrow className="h-6 w-6" strokeWidth={3} aria-label={round ? "and back" : "to"} /> {end.toCity}
            </>
          )}
        </h1>
        <p className="mt-1 text-[12.5px] text-white/80">
          {multi ? "Multi-city" : round ? "Round trip" : "One way"} · {airlines.join(", ")} · {ways.map((w) => ticketDay(w[0].depart)).join(" – ")}
        </p>
      </header>

      <div className="flex-1 px-4 sm:px-[52px]">
        <section className="relative -mt-12 rounded-2xl border border-[#e6eaf1] bg-white" style={{ boxShadow: "0 10px 28px rgb(28 41 66 / 0.13)" }}>
          {ways.map((w, wi) => (
            <div key={wi} className={cn(wi > 0 && "border-t border-dashed border-[#d5dbe6]")}>
              {ways.length > 1 && <p className={cn("px-5 pt-5 sm:px-7", LABEL)}>{multi ? `Flight ${wi + 1}` : wi ? "Return" : "Onward"}</p>}
              {w.map((seg, i) => (
                <div key={seg.id}>
                  {i > 0 && (
                    <p className="mx-5 rounded-lg bg-[#f5f7fc] px-3 py-1.5 text-center text-[11px] font-semibold text-[#5a667c] sm:mx-7">
                      Change planes in {seg.fromCity}{w[i - 1].layoverMin ? ` · ${minutesToDuration(w[i - 1].layoverMin!)}` : ""}
                    </p>
                  )}
                  <Leg seg={seg} />
                </div>
              ))}
            </div>
          ))}
          <dl className="grid break-inside-avoid grid-cols-2 rounded-b-2xl border-t border-dashed border-[#d5dbe6] bg-[#f7f9fd] sm:grid-cols-4">
            {[
              ["Airline PNR", pnrs.length ? pnrs.map((p) => <span key={p.route ?? p.pnr} className="block">{p.pnr}{p.route && <span className="ml-1.5 text-[10px] font-semibold text-[#7b879b]">{p.route}</span>}</span>) : "To follow"],
              ["Booking ID", bookingRef],
              ["Class", CABIN_LABEL[it.fare.cabin]],
              ["Travellers", paxCount(travellers)],
            ].map(([k, v], i) => (
              <div key={i} className={cn("px-5 py-3.5 sm:px-6", i % 2 === 1 && "border-l border-[#e6eaf1]", i === 2 && "sm:border-l sm:border-[#e6eaf1]")}>
                <dt className={LABEL}>{k}</dt>
                <dd className={cn("mt-1 text-[14px] font-extrabold", NAVY)}>{v}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="mt-6">
          <h2 className={cn("text-[10.5px] font-bold uppercase tracking-[0.16em]", ORANGE)}>Passengers</h2>
          <ul className="mt-3 divide-y divide-[#e6eaf1] rounded-2xl border border-[#e6eaf1]">
            {rows.map(({ t, seats, codes, ticket, extras }, i) => (
              <li key={i} className={cn("flex break-inside-avoid flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4 first:rounded-t-2xl last:rounded-b-2xl sm:flex-nowrap", i % 2 === 1 && "bg-[#fafbfe]")}>
                <div className="flex min-w-0 basis-full items-center gap-3.5 sm:flex-1 sm:basis-0">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#1c2942] text-[11.5px] font-bold text-white">{`${t.firstName[0] ?? ""}${t.lastName[0] ?? ""}`.toUpperCase()}</span>
                  <div className="min-w-0">
                    <p className={cn("text-[13.5px] font-bold leading-snug", NAVY)}>{t.title} {t.firstName} {t.lastName}</p>
                    <p className="text-[10px] text-[#8590a3]">{PAX[t.type]}{extras.length ? ` · ${extras.join(", ")}` : ""}</p>
                  </div>
                </div>
                <div className="w-[118px] shrink-0">
                  <p className={LABEL}>E-ticket no.</p>
                  <p className={cn("mt-0.5 break-words text-[12px] font-bold", NAVY)}>{ticket ?? (t.type === "INFANT" ? "With adult" : "Use the PNR")}</p>
                </div>
                <div className="w-[126px] shrink-0">
                  <p className={cn(LABEL, "leading-tight")}>Check-in · Cabin · Seat</p>
                  <p className={cn("mt-0.5 text-[12px] font-bold leading-snug", NAVY)}>
                    {t.type === "INFANT"
                      ? "As per airline"
                      : `${shortBaggage(checkin).replace(" kg", "\u00a0kg")} · ${shortBaggage(cabin).replace(" kg", "\u00a0kg")} · ${seats.some(Boolean) ? seats.map((s) => s ?? "–").join(" / ") : "seat at check-in"}`}
                  </p>
                </div>
                {rows.some((r) => r.codes.length) && (
                  <div className="w-[172px] shrink-0 space-y-5">
                    {codes.map((c) => <img key={c} src={barcode(c)} alt="Barcode with this passenger's name, PNR and flights" className="h-auto w-full" />)}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>

        <section className="mt-6 break-inside-avoid rounded-2xl border-[1.5px] border-[#f3bd97] bg-[#fff7f1] px-5 py-4">
          <h2 className="text-[10.5px] font-bold uppercase tracking-[0.16em] text-[#c2481a]">Before you fly</h2>
          <ul className={cn("mt-2 list-disc space-y-0.5 pl-6 text-[11.5px] leading-relaxed", NAVY)}>
            {ways.map((w, i) => {
              const by = reachBy(w);
              return (
                <li key={i} className="font-bold">
                  Your {multi ? `flight ${i + 1}` : round ? (i ? "return flight" : "onward flight") : "flight"} is on {ticketDay(w[0].depart, false)} at {fmtTime(w[0].depart)}.
                  {by && <> Please reach {w[0].fromCity} airport by {fmtTime(by)}{by.slice(0, 10) !== w[0].depart.slice(0, 10) ? ` on ${ticketDay(by, false)}` : ""}.</>}
                </li>
              );
            })}
            <li>
              {seatLines.length ? `${seatLines.join("; ")}. ` : ""}Check-in baggage: {checkin || "as per airline"}{/^\d/.test(checkin) ? " each" : ""}. Cabin baggage: {cabin || "as per airline"}{/^\d/.test(cabin) ? " each" : ""}.
              {travellers.some((t) => t.type === "INFANT") ? " An infant's allowance is set by the airline." : ""}
            </li>
            {ways.map((w, i) => {
              const l = w[w.length - 1];
              const t = terminalLabel(l.toTerminal);
              return <li key={`a${i}`}>You arrive in {l.toCity}{t ? ` at ${t}` : ""} at {fmtTime(l.arrive)}{l.arrive.slice(0, 10) !== w[0].depart.slice(0, 10) ? ` on ${ticketDay(l.arrive, false)}` : ""}.</li>;
            })}
          </ul>
        </section>

        <section className="mb-5 mt-5">
          <h2 className={cn(LABEL, "text-[10.5px]")}>Good to know</h2>
          <ol className="mt-2 list-decimal gap-x-9 pl-4 text-[10.5px] leading-normal text-[#56627a] sm:columns-2">
            {know.map((k, i) => <li key={i} className="mb-1.5 break-inside-avoid">{k}</li>)}
          </ol>
        </section>
      </div>

      <footer className="flex break-inside-avoid flex-wrap items-center justify-between gap-x-4 gap-y-3 bg-[#f1f4fa] px-5 py-4 sm:flex-nowrap sm:px-[52px]">
        <LogoImage tagline className="h-[29px] shrink-0" />
        <div className={cn("text-[10px] leading-relaxed sm:text-right", NAVY)}>
          <p>Wishing you a pleasant journey! · For assistance: <span className={cn("font-bold", ORANGE)}>{phones.join(" / ")}</span></p>
          <p>{email} · {BRAND.ticketAddress.full}</p>
        </div>
      </footer>
    </article>
  );
}
