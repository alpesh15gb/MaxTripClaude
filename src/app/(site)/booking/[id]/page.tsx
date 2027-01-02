import { SELF_CANCEL } from "@/lib/site/offer";
import { forCustomer } from "@/lib/site/customer-text";
import { emailEnabled } from "@/lib/email";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AlertTriangle, CircleX, CreditCard, Download, Headset, Hourglass, Mail, Phone, RefreshCw, Ban, Armchair, Luggage, Utensils, Building2, Wallet, ArrowRight, Loader2, Plane } from "lucide-react";
import type { Payment } from "@prisma/client";
import { getBooking } from "@/lib/booking/service";
import { canAccessBooking, canEditBooking, retryPaymentAction } from "@/app/actions/booking";
import { returnedPayment } from "@/lib/booking/refunds";
import { getSettings } from "@/lib/pricing";
import { ticketFor } from "@/lib/booking/ticket";
import type { Itinerary, SelectedAddon, Traveller } from "@/lib/booking/types";
import { customerStatus, STATUS_TONE } from "@/lib/booking/types";
import { ItinerarySummary } from "@/components/booking/itinerary-summary";
import { PriceBreakdown } from "@/components/booking/price-breakdown";
import { CrossSell } from "@/components/booking/cross-sell";
import { Confetti } from "@/components/booking/confetti";
import { CopyButton } from "@/components/booking/copy-button";
import { AutoRefresh } from "@/components/booking/auto-refresh";
import { ManageBooking } from "@/components/booking/manage-booking";
import { checkinOpen, checkinUrl } from "@/lib/booking/checkin";
import { selfCancelBlocker } from "@/lib/booking/cancellation";
import { gatewayName } from "@/lib/payments/names";
import { db } from "@/lib/db";
import { Badge, LinkButton, buttonClass } from "@/components/ui";
import { Maxi } from "@/components/maxi";
import { SubmitButton } from "@/components/ui/submit-button";
import { cn, fmtDate, fmtDateTime, money, safeJson } from "@/lib/format";

export const metadata: Metadata = { title: "Your booking", robots: { index: false } };

const REF_LABEL: Record<string, string> = { FLIGHT: "PNR", HOTEL: "Confirmation no.", CAB: "Booking ID", INSURANCE: "TripSafe ID" };
const DOC_LABEL: Record<string, string> = { FLIGHT: "e-ticket", HOTEL: "hotel voucher", CAB: "booking confirmation", INSURANCE: "booking confirmation" };
const METHOD_LABEL: Record<string, string> = { CARD: "Card", UPI: "UPI", NETBANKING: "Net banking", WALLET: "Wallet", EMI: "EMI", PAYLATER: "Pay later" };

function paymentLabel(p?: Payment) {
  if (!p) return null;
  if (p.provider === "WALLET") return { icon: Wallet, t: "Company wallet" };
  if (p.provider === "CREDIT") return { icon: Building2, t: "Company credit line" };
  return { icon: CreditCard, t: `${p.method ? METHOD_LABEL[p.method] ?? p.method : "Online payment"} via ${gatewayName(p.provider)}${p.provider === "MOCK" ? " (sandbox)" : ""}` };
}

// Always our own words: the saved reason is for staff and can carry the supplier's.
const WAITING_TEXT: Record<string, string> = {
  FLIGHT: "The airline is issuing your ticket.",
  HOTEL: "We're waiting for the hotel's final confirmation.",
  CAB: "We're waiting for the cab operator's confirmation.",
  INSURANCE: "The insurer is issuing your policy.",
};
const ISSUING_TITLE: Record<string, string> = {
  FLIGHT: "Your ticket is being issued",
  HOTEL: "Your stay is being confirmed",
  CAB: "Your cab is being confirmed",
  INSURANCE: "Your policy is being issued",
};

export default async function BookingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = await getBooking(id);
  if (!b || !(await canAccessBooking(b))) notFound();
  if (b.status === "DRAFT") redirect(`/checkout/${b.id}`);
  const canEdit = await canEditBooking(b);
  const canPay = ["PAYMENT_FAILED", "PENDING_PAYMENT"].includes(b.status) && canEdit;
  const returned = returnedPayment(b.payments);
  const it = safeJson<Itinerary | null>(b.itinerary, null);
  if (!it) notFound();
  const travellers = safeJson<Traveller[]>(b.travellers, []);
  const addons = safeJson<SelectedAddon[]>(b.addons, []);
  const violations = safeJson<string[]>(b.policyViolations, []);
  const settings = await getSettings();
  const latest = b.payments[0];
  const success = b.payments.find((p) => p.status === "SUCCESS") ?? b.payments.find((p) => p.status === "REFUNDED" && p.captured == null);
  const pay = paymentLabel(success);
  const tickets = (b.ticketNumbers ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const firstName = (travellers[0]?.firstName || b.contactName?.split(" ")[0] || "").trim();
  const paid = b.status === "CONFIRMED" || !!b.payments.find((p) => p.status === "SUCCESS");
  const firstSeg = it.kind === "FLIGHT" ? it.option.segments[0] : undefined;
  const checkin = b.status === "CONFIRMED" && firstSeg && checkinOpen(firstSeg.depart) ? checkinUrl(firstSeg.airline) : null;
  const selfServe = b.status === "CONFIRMED" && b.product !== "INSURANCE";
  const openChange = selfServe ? await db.changeRequest.findFirst({ where: { bookingId: b.id, status: "OPEN" }, orderBy: { createdAt: "desc" } }) : null;
  const twoDates = it.kind === "HOTEL" || (it.kind === "FLIGHT" && !!(it.search.returnDate || it.search.legs));

  return (
    <div className="min-h-dvh bg-ink-50 pb-16">
      <Hero b={b} firstName={firstName} violations={violations} latest={latest} supportPhone={settings["brand.supportPhone"]} canPay={canPay} returned={returned} />

      <div className="container-page relative -mt-16 grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="min-w-0 space-y-6">
          <div>
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="text-base font-bold text-white">Trip details</h2>
              <Badge tone={STATUS_TONE[b.status] === "neutral" ? "neutral" : STATUS_TONE[b.status]} dot>
                {customerStatus(b)}
              </Badge>
            </div>
            <ItinerarySummary it={it} />
          </div>

          {travellers.length > 0 && (
            <section className="rounded-2xl border border-ink-100 bg-white shadow-soft">
              <div className="border-b border-ink-100 px-5 py-4">
                <h2 className="font-bold text-ink-900">{it.kind === "HOTEL" ? "Guests" : "Travellers"}</h2>
              </div>
              <ul className="divide-y divide-ink-100">
                {travellers.map((t, i) => {
                  const mine = addons.filter((a) => a.traveller === i);
                  const ticket = ticketFor(travellers, tickets, i);
                  return (
                    <li key={i} className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-center gap-3">
                        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-50 text-sm font-bold text-brand-700">
                          {(t.firstName[0] ?? "").toUpperCase()}
                          {(t.lastName[0] ?? "").toUpperCase()}
                        </span>
                        <div>
                          <p className="font-semibold text-ink-900">
                            {t.title} {t.firstName} {t.lastName}
                          </p>
                          <p className="text-xs text-ink-500">
                            {t.type === "ADULT" ? "Adult" : t.type === "CHILD" ? "Child" : "Infant"}
                            {t.dob ? ` · DOB ${fmtDate(t.dob, { day: "numeric", month: "short", year: "numeric" })}` : ""}
                            {t.passportNo ? ` · Passport ••••${t.passportNo.slice(-4)}` : ""}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5 sm:justify-end">
                        {mine.map((a) => (
                          <span key={`${a.type}${a.segmentId ?? ""}${a.code}`} className="inline-flex items-center gap-1 rounded-full bg-ink-100 px-2.5 py-1 text-xs font-medium text-ink-700">
                            {a.type === "baggage" ? <Luggage className="h-3 w-3" /> : a.type === "seat" ? <Armchair className="h-3 w-3" /> : <Utensils className="h-3 w-3" />} {a.label}
                          </span>
                        ))}
                        {ticket && <span className="rounded-full bg-emerald-50 px-2.5 py-1 font-mono text-xs font-semibold text-emerald-700">Ticket {ticket}</span>}
                      </div>
                    </li>
                  );
                })}
              </ul>
              {(b.contactEmail || b.contactPhone) && (
                <div className="flex flex-wrap gap-x-6 gap-y-1 border-t border-ink-100 px-5 py-3 text-sm text-ink-600">
                  {b.contactEmail && (
                    <span className="flex items-center gap-1.5">
                      <Mail className="h-4 w-4 text-ink-400" /> {b.contactEmail}
                    </span>
                  )}
                  {b.contactPhone && (
                    <span className="flex items-center gap-1.5">
                      <Phone className="h-4 w-4 text-ink-400" /> +91 {b.contactPhone}
                    </span>
                  )}
                  {b.channel === "CORPORATE" && b.company && (
                    <span className="flex items-center gap-1.5">
                      <Building2 className="h-4 w-4 text-ink-400" /> {b.company.name}
                      {b.traveller ? ` · for ${b.traveller.name}` : ""}
                    </span>
                  )}
                </div>
              )}
            </section>
          )}
        </div>

        <aside className="space-y-4 lg:pt-9">
          <section className="rounded-2xl border border-ink-100 bg-white p-5 shadow-soft">
            <h2 className="mb-4 font-bold text-ink-900">{paid ? "Payment" : "Price"}</h2>
            <PriceBreakdown b={b} it={it} addons={addons} paid={paid} />
            {pay && (
              <p className="mt-4 flex items-center gap-2 rounded-xl bg-ink-50 px-3 py-2.5 text-sm text-ink-700">
                <pay.icon className="h-4 w-4 text-ink-400" /> {pay.t}
                {success?.status === "REFUNDED" && <Badge tone="info" className="ml-auto">Refunded</Badge>}
              </p>
            )}
            {returned && b.status !== "PAYMENT_FAILED" && <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2.5 text-sm text-amber-900">There was also another payment. {returned}</p>}
            {b.status === "CONFIRMED" && (
              <Link href={`/booking/${b.id}/ticket`} className={buttonClass("primary", "md", "mt-4 w-full")}>
                <Download className="h-4 w-4" /> {it.kind === "FLIGHT" ? "E-ticket" : it.kind === "HOTEL" ? "Hotel voucher" : "Booking confirmation"} (print or PDF)
              </Link>
            )}
            {checkin && (
              <a href={checkin} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary", "md", "mt-2 w-full")}>
                <Plane className="h-4 w-4" /> Web check-in with the airline
              </a>
            )}
            {b.status === "CONFIRMED" && b.invoiceNo && (
              <Link href={`/booking/${b.id}/invoice`} className={buttonClass("outline", "md", "mt-2 w-full")}>
                <Download className="h-4 w-4" /> Download invoice
              </Link>
            )}
          </section>

          <section className="rounded-2xl border border-ink-100 bg-white p-5 shadow-soft">
            <h2 className="font-bold text-ink-900">Manage booking</h2>
            {selfServe && canEdit && (
              <ManageBooking
                bookingId={b.id}
                product={b.product}
                cancelBlock={SELF_CANCEL ? selfCancelBlocker(b) : "To cancel this booking, please call or email us. We'll tell you the charges and your refund first."}
                canChange={b.product === "FLIGHT" || b.product === "HOTEL"}
                twoDates={twoDates}
                openChange={openChange ? `You asked for a date change on ${fmtDateTime(openChange.createdAt)}. We'll contact you with the cost.` : null}
              />
            )}
            <p className="mt-4 text-sm text-ink-500">{selfServe && canEdit ? "Anything else, like adding a bag or a name correction?" : "Need help with this booking?"} Call or write to our Secunderabad desk, open 9 AM to 9 PM every day.</p>
            <div className="mt-4 grid gap-2">
              <a href={`tel:${settings["brand.supportPhone"].replace(/\s/g, "")}`} className="flex min-h-11 items-center gap-3 rounded-xl bg-ink-50 px-3 text-sm font-semibold text-ink-800 transition hover:bg-ink-100">
                <Headset className="h-4 w-4 text-brand-600" /> {settings["brand.supportPhone"]}
              </a>
              <a href={`mailto:${settings["brand.supportEmail"]}?subject=${encodeURIComponent(`Booking ${b.ref}`)}`} className="flex min-h-11 items-center gap-3 rounded-xl bg-ink-50 px-3 text-sm font-semibold text-ink-800 transition hover:bg-ink-100">
                <Mail className="h-4 w-4 text-brand-600" /> {settings["brand.supportEmail"]}
              </a>
            </div>
            <p className="mt-3 text-xs text-ink-400">Quote booking ref {b.ref}. Booked {fmtDateTime(b.createdAt)}.</p>
          </section>

          {(b.status === "CONFIRMED" || b.status === "PENDING_APPROVAL") && <CrossSell it={it} />}

          <Link href="/trips" className="flex items-center justify-center gap-1.5 py-2 text-sm font-semibold text-brand-600 hover:text-brand-700">
            View all my trips <ArrowRight className="h-4 w-4" />
          </Link>
        </aside>
      </div>
    </div>
  );
}

type B = NonNullable<Awaited<ReturnType<typeof getBooking>>>;

function Hero({ b, firstName, violations, latest, supportPhone, canPay, returned }: { b: B; firstName: string; violations: string[]; latest?: Payment; supportPhone: string; canPay: boolean; returned: string | null }) {
  const shell = "relative overflow-hidden pb-24 pt-8 text-white sm:pb-28 sm:pt-12";
  const ref = (
    <div className="mt-6 flex flex-wrap gap-3">
      <RefChip label="Booking ref" value={b.ref} />
      {/* Until it is confirmed, the supplier's number is an order number that a hotel or airline can't find. */}
      {b.pnr && !["PENDING_PAYMENT", "FAILED"].includes(b.status) && <RefChip label={REF_LABEL[b.product] ?? "Confirmation"} value={b.pnr} />}
    </div>
  );

  if (b.status === "CONFIRMED") {
    return (
      <section className={cn(shell, "hero-mesh")}>
        <Confetti />
        <div className="container-page relative">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            <Maxi pose="done" eager float className="h-28 self-start sm:h-32 sm:self-auto" />
            <div className="animate-fade-up">
              <p className="text-sm font-bold uppercase tracking-[0.14em] text-emerald-300">Booking confirmed</p>
              <h1 className="mt-1 text-balance text-3xl font-extrabold tracking-tight sm:text-4xl">{firstName ? `You're all set, ${firstName}!` : "You're all set!"}</h1>
              <p className="mt-2 max-w-xl text-white/75">
                {b.title} · {b.subtitle}
              </p>
            </div>
          </div>
          {ref}
          {b.contactEmail && (
            <p className="mt-5 flex items-start gap-2 text-sm text-white/80">
              <Mail className="mt-0.5 h-4 w-4 shrink-0 text-accent-300" />
              <span>
                {emailEnabled() && b.status === "CONFIRMED" ? `Your ${DOC_LABEL[b.product]} has been sent to ` : `Booking updates go to `}<span className="inline-block max-w-full break-words font-semibold text-white">{b.contactEmail}</span>
              </span>
            </p>
          )}
        </div>
      </section>
    );
  }

  if (b.status === "PENDING_APPROVAL") {
    return (
      <section className={cn(shell, "bg-gradient-to-br from-amber-500 via-amber-600 to-orange-700")}>
        <div className="container-page relative">
          <HeroHead icon={<Hourglass className="h-8 w-8" />} eyebrow="Awaiting approval" title="Sent to your manager for approval" sub={`${b.title} · ${b.subtitle}`} />
          {violations.length > 0 && (
            <div className="mt-5 max-w-2xl rounded-2xl bg-white/15 p-4 text-sm ring-1 ring-white/20">
              <p className="font-semibold">Why it needs approval</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-white/90">
                {violations.map((v) => (
                  <li key={v}>{v}</li>
                ))}
              </ul>
            </div>
          )}
          <p className="mt-4 text-sm text-white/85">We&apos;ll book it the moment it&apos;s approved and email {b.contactEmail ?? "you"}. Prices aren&apos;t guaranteed until then.</p>
          {ref}
        </div>
      </section>
    );
  }

  if (b.status === "PAYMENT_FAILED") {
    const wallet = /wallet|credit/i.test(b.failureReason ?? "");
    // Approved by the company, but the trip couldn't be booked: nobody tried to pay by card.
    const notTried = !wallet && !returned && !latest && !!b.failureReason;
    return (
      <section className={cn(shell, "bg-gradient-to-br from-rose-600 via-rose-700 to-ink-900")}>
        <div className="container-page relative">
          <HeroHead icon={<CircleX className="h-8 w-8" />} eyebrow={notTried ? "Not booked yet" : "Payment unsuccessful"} title={notTried ? "This trip isn't booked yet" : returned && !wallet ? "Your payment couldn't be used" : "Your payment didn't go through"} sub={returned && !wallet ? returned : wallet || notTried ? forCustomer(b.failureReason) ?? "" : "No money was deducted. If it was, it'll be refunded automatically within 5–7 working days."} />
          {canPay && (
            <div className="mt-6 flex flex-wrap gap-3">
              <form action={retryPaymentAction}>
                <input type="hidden" name="bookingId" value={b.id} />
                {wallet && <input type="hidden" name="payByCard" value="1" />}
                <SubmitButton variant="white" size="lg" pendingText="Starting payment…">
                  <RefreshCw className="h-4 w-4" /> {wallet ? "Pay by card" : notTried ? "Try again" : `Retry payment · ${money(b.total)}`}
                </SubmitButton>
              </form>
              {wallet && (
                <form action={retryPaymentAction}>
                  <input type="hidden" name="bookingId" value={b.id} />
                  <SubmitButton variant="ghost" size="lg" className="text-white hover:bg-white/15 hover:text-white" pendingText="Trying…">
                    Try the company account again
                  </SubmitButton>
                </form>
              )}
              <LinkButton href={`/checkout/${b.id}`} variant="ghost" size="lg" className="text-white hover:bg-white/15 hover:text-white">
                Edit details
              </LinkButton>
            </div>
          )}
          {ref}
        </div>
      </section>
    );
  }

  if (b.status === "FAILED") {
    return (
      <section className={cn(shell, "bg-gradient-to-br from-ink-800 via-ink-900 to-ink-950")}>
        <div className="container-page relative">
          <HeroHead
            icon={<AlertTriangle className="h-8 w-8 text-amber-300" />}
            eyebrow="Booking not confirmed"
            title="We couldn't confirm this booking"
            sub={`The ${b.product === "FLIGHT" ? "airline" : b.product === "HOTEL" ? "hotel" : "partner"} couldn't confirm your booking. ${
              b.payments.some((p) => p.status === "SUCCESS")
                ? `Our desk is returning your ${money(b.total)} and will email you once it is on its way. Banks usually show it within 5 to 7 working days after that.`
                : b.payments.some((p) => p.status === "REFUNDED" && ["WALLET", "CREDIT"].includes(p.provider))
                  ? `${money(b.total)} is back on your company's MaxTravel account.`
                  : `We've sent back your ${money(b.total)}. It should reach your original payment method in 5–7 working days.`
            }`}
          />
          <div className="mt-6 flex flex-wrap gap-3">
            <LinkButton href={b.product === "FLIGHT" ? "/flights" : b.product === "HOTEL" ? "/hotels" : b.product === "CAB" ? "/cabs" : "/insurance"} variant="white" size="lg">
              Search again
            </LinkButton>
            <a href={`tel:${supportPhone.replace(/\s/g, "")}`} className={buttonClass("ghost", "lg", "text-white hover:bg-white/15 hover:text-white")}>
              <Headset className="h-4 w-4" /> Talk to us
            </a>
          </div>
          {ref}
        </div>
      </section>
    );
  }

  if (b.status === "PENDING_PAYMENT") {
    const confirming = latest?.status === "INITIATED";
    const ticketing = !confirming && b.payments.some((p) => p.status === "SUCCESS");
    return (
      <section className={cn(shell, "hero-mesh")}>
        <AutoRefresh max={360} check={confirming && latest?.provider === "PHONEPE" ? `/api/bookings/${b.id}/payment` : undefined} />
        <div className="container-page relative">
          <HeroHead
            icon={<Loader2 className="h-8 w-8 animate-spin" />}
            eyebrow={ticketing ? "Payment received" : "Payment pending"}
            title={ticketing ? ISSUING_TITLE[b.product] ?? "Your booking is being confirmed" : "We're confirming your payment"}
            sub={ticketing ? `${WAITING_TEXT[b.product] ?? "We're waiting for the final confirmation."} You don't need to pay or book again. We'll email you as soon as it's confirmed, and if it can't be, you'll get your money back.` : "This page updates automatically. If you closed the payment window, you can continue where you left off."}
          />
          {confirming && canPay && latest?.redirectUrl && (
            <div className="mt-6">
              <a href={latest.redirectUrl} className={buttonClass("white", "lg")}>
                Continue payment · {money(b.total)}
              </a>
            </div>
          )}
          {ref}
        </div>
      </section>
    );
  }

  if (b.status === "CANCELLING") {
    return (
      <section className={cn(shell, "bg-gradient-to-br from-ink-700 to-ink-900")}>
        <div className="container-page relative">
          <HeroHead icon={<Hourglass className="h-8 w-8" />} eyebrow="Cancellation in progress" title="We've asked for this booking to be cancelled" sub={`${b.title} · We'll email you when ${b.product === "FLIGHT" ? "the airline" : "the supplier"} confirms and your refund is on its way.`} />
          {ref}
        </div>
      </section>
    );
  }

  // CANCELLED / REJECTED
  const rejected = b.status === "REJECTED";
  return (
    <section className={cn(shell, rejected ? "bg-gradient-to-br from-rose-700 to-ink-900" : "bg-gradient-to-br from-ink-700 to-ink-900")}>
      <div className="container-page relative">
        <HeroHead
          icon={rejected ? <CircleX className="h-8 w-8" /> : <Ban className="h-8 w-8" />}
          eyebrow={rejected ? "Not approved" : "Cancelled"}
          title={rejected ? "Your manager didn't approve this trip" : "This booking was cancelled"}
          sub={rejected ? (forCustomer(b.failureReason) ?? "No payment was taken.") : "Any refund due goes back to the original payment method in 5–7 working days."}
        />
        {ref}
      </div>
    </section>
  );
}

function HeroHead({ icon, eyebrow, title, sub }: { icon: React.ReactNode; eyebrow: string; title: string; sub: string }) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
      <span className="grid h-16 w-16 shrink-0 place-items-center rounded-full bg-white/15 ring-1 ring-white/25">{icon}</span>
      <div className="animate-fade-up">
        <p className="text-sm font-bold uppercase tracking-[0.14em] text-white/70">{eyebrow}</p>
        <h1 className="mt-1 text-balance text-2xl font-extrabold tracking-tight sm:text-3xl">{title}</h1>
        <p className="mt-2 max-w-2xl text-white/80">{sub}</p>
      </div>
    </div>
  );
}

function RefChip({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center gap-2 rounded-xl bg-white/10 py-1.5 pl-3.5 pr-1.5 ring-1 ring-white/20 backdrop-blur">
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-wider text-white/60">{label}</p>
        <p className="font-mono text-base font-bold tracking-wider">{value}</p>
      </div>
      <CopyButton value={value} label={label} />
    </div>
  );
}

