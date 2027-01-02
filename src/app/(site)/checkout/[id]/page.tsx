import { RequestForm } from "@/components/checkout/request-form";
import { offlineReason } from "@/lib/booking/sales";
import { getSettings } from "@/lib/pricing";
import { telHref } from "@/lib/brand";
import { gatewayName } from "@/lib/payments/names";
import { paymentMode } from "@/lib/payments/real-money";
import { savedTravellers } from "@/lib/saved-travellers";
import type { Metadata } from "next";
import { FareHold } from "@/components/checkout/fare-hold";
import { notFound, redirect } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { checkoutItinerary, customerPrice } from "@/lib/booking/customer-price";
import { getBooking, policyFare, visiblePromos } from "@/lib/booking/service";
import { canAccessBooking, canEditBooking, maySeePassports } from "@/app/actions/booking";
import { returnedPayment } from "@/lib/booking/refunds";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { needsApproval, policyViolations } from "@/lib/booking/policy";
import type { Itinerary, SelectedAddon, Traveller } from "@/lib/booking/types";
import { ItinerarySummary } from "@/components/booking/itinerary-summary";
import { CheckoutSteps } from "@/components/checkout/steps";
import { CheckoutForm, type CorporateInfo, type TravellerSlot } from "@/components/checkout/checkout-form";
import { Alert } from "@/components/ui";
import { money, safeJson, toDay } from "@/lib/format";
import { coverOffers, type FlightCover } from "@/lib/booking/flight-cover";

export const metadata: Metadata = { title: "Checkout", robots: { index: false } };

const PRODUCT_TITLE: Record<string, string> = { FLIGHT: "Review your flight", HOTEL: "Review your stay", CAB: "Review your ride", INSURANCE: "Review your policy" };

function slotsFor(it: Itinerary): TravellerSlot[] {
  if (it.kind === "FLIGHT") {
    const { adults, children, infants } = it.search.pax;
    return [
      ...Array.from({ length: adults }, (_, i) => ({ type: "ADULT" as const, label: `Adult ${i + 1}` })),
      ...Array.from({ length: children }, (_, i) => ({ type: "CHILD" as const, label: `Child ${i + 1} · 2–11 yrs` })),
      ...Array.from({ length: infants }, (_, i) => ({ type: "INFANT" as const, label: `Infant ${i + 1} · under 2` })),
    ];
  }
  if (it.kind === "HOTEL") {
    // Every guest, room by room with adults first: the supplier is told who sleeps where.
    return it.search.rooms.flatMap((r, i) => [
      ...Array.from({ length: r.adults }, (_, a) => ({ type: "ADULT" as const, label: `Room ${i + 1} · Adult ${a + 1}${a === 0 ? " (lead guest)" : ""}` })),
      ...Array.from({ length: r.children }, (_, c) => ({ type: "CHILD" as const, label: `Room ${i + 1} · Child ${c + 1}${r.childAges?.[c] !== undefined ? ` · age ${r.childAges[c]}` : ""}` })),
    ]);
  }
  if (it.kind === "INSURANCE") {
    return it.search.ages.map((age, i) => ({ type: age < 12 ? ("CHILD" as const) : ("ADULT" as const), label: `Traveller ${i + 1} · age ${age}`, age }));
  }
  return [{ type: "ADULT", label: "Lead passenger" }];
}

/** Why "Retry payment" brought someone back here. */
const RETRY_NOTE: Record<string, string> = {
  changed: "The price or the extras of this trip changed since you last looked, so nothing was charged. Please check the total below and pay again.",
  gone: "This trip isn't available at this price any more, so nothing was charged. Please search again.",
  retry: "We couldn't start the payment just now, so nothing was charged. Please try again in a few minutes, or call us.",
};

export default async function CheckoutPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ why?: string | string[] }> }) {
  const { id } = await params;
  const why = RETRY_NOTE[String((await searchParams).why)];
  const b = await getBooking(id);
  if (!b || !(await canAccessBooking(b))) notFound();
  if (!["DRAFT", "PENDING_PAYMENT", "PAYMENT_FAILED"].includes(b.status) || b.payments.some((p) => p.status === "SUCCESS")) redirect(`/booking/${b.id}`);
  // Someone who only looked up a company booking can see it, but not change or pay for it here.
  if (!(await canEditBooking(b))) {
    if (b.status === "DRAFT") notFound();
    redirect(`/booking/${b.id}`);
  }
  const it = safeJson<Itinerary | null>(b.itinerary, null);
  if (!it) notFound();

  const user = await currentUser();
  if (await offlineReason(b.product)) {
    const s = await getSettings();
    const phone = s["brand.supportPhone"];
    return (
      <div className="min-h-dvh bg-ink-50">
        <div className="hero-mesh text-white">
          <div className="container-page py-5 sm:py-6">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-white/60">Trip {b.ref}</p>
            <h1 className="text-xl font-extrabold tracking-tight sm:text-2xl">Request this trip</h1>
          </div>
        </div>
        <div className="container-page grid gap-6 py-6 sm:py-8 lg:grid-cols-[1fr_400px] lg:items-start">
          <div className="min-w-0 space-y-4">
            <ItinerarySummary it={it} />
            <p className="flex items-baseline justify-between gap-4 rounded-2xl border border-ink-100 bg-white p-5 shadow-soft">
              <span className="text-sm text-ink-600">Price when you searched, with our booking fee. We confirm it when we call.</span>
              <span className="text-2xl font-extrabold text-ink-900 tabular">{money(b.total)}</span>
            </p>
          </div>
          <RequestForm
            bookingId={b.id}
            contact={{ name: b.contactName ?? user?.name ?? "", email: b.contactEmail ?? user?.email ?? "", phone: (b.contactPhone ?? user?.phone ?? "").replace(/\D/g, "").slice(-10) }}
            deskPhone={phone}
            deskTel={telHref(phone)}
          />
        </div>
      </div>
    );
  }
  const channel = b.channel === "CORPORATE" ? "CORPORATE" : "B2C";
  const promos = (await visiblePromos(b.product, channel)).map((p) => ({ code: p.code, title: p.title, description: p.description }));
  const savedGst = safeJson<{ gst?: { number: string; name: string; email: string; phone: string; address: string } }>(b.gstDetails, {}).gst ?? null;

  let corporate: CorporateInfo | null = null;
  if (channel === "CORPORATE" && b.company) {
    const c = b.company;
    const canChoose = !!user && user.companyId === c.id && ["CORP_ADMIN", "CORP_APPROVER"].includes(user.role);
    // Colleagues' details go to the browser only for people who may book for them. Everyone else gets
    // the traveller's name and nothing more.
    const employees: CorporateInfo["employees"] = canChoose
      ? await db.user.findMany({
          where: { companyId: c.id, active: true },
          orderBy: { name: "asc" },
          select: { id: true, name: true, email: true, phone: true, department: true, employeeCode: true },
        })
      : b.traveller
        ? [{ id: b.traveller.id, name: b.traveller.name }]
        : [];
    const violations = policyViolations(c.policy, it, policyFare(b), b.travelDate, { insured: !!b.insurance });
    const billingMode = (c.billingMode as CorporateInfo["billingMode"]) ?? "WALLET";
    const billingNote =
      billingMode === "WALLET"
        ? `Charged to ${c.name} wallet · balance ${money(c.walletBalance)}`
        : billingMode === "CREDIT"
          ? `Billed to ${c.name} credit line · ${money(c.creditLimit - c.creditUsed)} available`
          : `${c.name} pays by card. You'll complete payment securely on the next step.`;
    corporate = {
      companyName: c.name,
      employees,
      canChoose,
      defaultTravellerId: b.travellerUserId ?? user?.id ?? null,
      violations,
      needsApproval: !b.approvedAt && needsApproval(c.policy, violations),
      billingMode,
      billingNote,
      lowFunds: billingMode === "WALLET" ? c.walletBalance < b.total : billingMode === "CREDIT" ? c.creditLimit - c.creditUsed < b.total : false,
    };
  }

  const initialGst =
    savedGst ??
    (channel === "CORPORATE" && b.company?.gstin
      ? { number: b.company.gstin, name: b.company.legalName ?? b.company.name, email: b.company.contactEmail, phone: b.company.contactPhone ?? "", address: [b.company.address, b.company.city, b.company.state].filter(Boolean).join(", ") }
      : null);
  const initialContact = {
    name: b.contactName ?? user?.name ?? "",
    email: b.contactEmail ?? user?.email ?? "",
    phone: (b.contactPhone ?? user?.phone ?? "").replace(/\D/g, "").slice(-10),
  };
  const travelDate = it.kind === "FLIGHT" ? it.search.date : it.kind === "HOTEL" ? it.search.checkIn : it.kind === "CAB" ? it.search.date : it.kind === "INSURANCE" ? it.search.startDate : toDay(new Date());
  const priceChanged = (it.kind === "FLIGHT" || it.kind === "HOTEL") && it.priceChanged ? it.priceChanged : null;
  // TripSafe cover for flights: quoted for this trip; never preselected.
  const savedCover = safeJson<FlightCover | null>(b.insurance, null);
  const quote = it.kind === "FLIGHT" ? await coverOffers(it, channel, b.companyId) : null;
  const cover = quote
    ? {
        international: quote.search.tripType === "INTERNATIONAL",
        destination: quote.search.destination,
        offers: quote.offers.map((o) => (savedCover?.plan.id === o.id ? { ...o, price: savedCover.sell } : o)),
        selected: savedCover && quote.offers.some((o) => o.id === savedCover.plan.id) ? savedCover.plan.id : null,
      }
    : null;

  // Someone who found this booking by its reference types passport and birth details again.
  const full = await maySeePassports(b);
  const saved = safeJson<Traveller[]>(b.travellers, []);
  const travellersShown = full ? saved : saved.map((t) => ({ ...t, dob: undefined, passportNo: undefined, passportExpiry: undefined, pan: undefined }));

  const returned = returnedPayment(b.payments);

  return (
    <div className="min-h-dvh bg-ink-50">
      <div className="hero-mesh text-white">
        <div className="container-page flex flex-col gap-4 py-5 sm:flex-row sm:items-center sm:justify-between sm:py-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-white/60">Booking {b.ref}</p>
            <h1 className="text-xl font-extrabold tracking-tight sm:text-2xl">{PRODUCT_TITLE[b.product] ?? "Checkout"}</h1>
          </div>
          <CheckoutSteps current={1} />
        </div>
      </div>
      <div className="container-page py-6 sm:py-8">
        {b.status === "PAYMENT_FAILED" && returned && (
          <Alert tone="error" title="Your last payment wasn't used" className="mb-5">
            {returned} Please check the details and total below before you pay again.
          </Alert>
        )}
        {why ? (
          <Alert tone="warning" title="Your payment hasn't started" className="mb-5">
            {why}
          </Alert>
        ) : (
          b.status === "PAYMENT_FAILED" &&
          !returned && (
            <Alert tone="error" title="Your last payment didn't go through" className="mb-5">
              Check your details and try again. If your bank did take the money, it comes back by itself within 5 to 7 working days.
            </Alert>
          )
        )}
        {priceChanged && (
          <div className="mb-5 flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div>
              <p className="font-bold">The {it.kind === "FLIGHT" ? "airline" : "hotel"} updated the price</p>
              <p className="mt-0.5">
                The fare went {priceChanged.to > priceChanged.from ? "up" : "down"} since you searched. The total below is the latest confirmed price.
              </p>
            </div>
          </div>
        )}
        {it.kind === "FLIGHT" && it.sessionExpiresAt && ["DRAFT", "PAYMENT_FAILED"].includes(b.status) && <FareHold until={it.sessionExpiresAt} />}
        <div>
          <CheckoutForm
            summary={<ItinerarySummary it={it} />}
            bookingId={b.id}
            product={b.product}
            it={checkoutItinerary(it)}
            prices={{ ...customerPrice(b), promoCode: b.promoCode }}
            slots={slotsFor(it)}
            initialTravellers={travellersShown}
            initialAddons={safeJson<SelectedAddon[]>(b.addons, [])}
            initialContact={initialContact}
            initialGst={initialGst}
            promos={promos}
            corporate={corporate}
            travelDate={travelDate}
            gateway={gatewayName(paymentMode())}
            nights={it.kind === "HOTEL" ? it.nights : undefined}
            cover={cover}
            saved={user ? await savedTravellers(user.id) : undefined}
          />
        </div>
      </div>
    </div>
  );
}
