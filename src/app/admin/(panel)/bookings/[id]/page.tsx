import { duplicateOf, tripRoute } from "@/lib/providers/types";
import { dueRefunds, unclearRefunds } from "@/lib/booking/refunds";
import { requireAdmin } from "@/lib/auth";
import { coverStatus } from "@/components/booking/price-breakdown";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  BadgeCheck,
  ArrowRight,
  Ban,
  BedDouble,
  Building2,
  Car,
  CheckCircle2,
  CircleDot,
  Clock,
  CreditCard,
  FileText,
  Mail,
  Phone,
  Plane,
  RefreshCw,
  ShieldCheck,
  Undo2,
  UserRound,
  XCircle,
} from "lucide-react";
import { db } from "@/lib/db";
import { cn, fmtDate, fmtDateTime, fmtTime, minutesToDuration, money, money2, safeJson, terminalLabel, timeAgo } from "@/lib/format";
import { STATUS_LABEL } from "@/lib/booking/types";
import type { Itinerary, SelectedAddon, Traveller } from "@/lib/booking/types";
import { CABIN_LABEL } from "@/lib/providers/types";
import { CITY_BY_CODE } from "@/lib/providers/mock/data";
import { marginOf, PRODUCT_SINGULAR, REFUND_MARK, signed, STAGE_LABEL } from "@/lib/admin/constants";
import { Badge, buttonClass } from "@/components/ui";
import { ConfirmAction } from "@/components/admin/client";
import { Dl, PageHeader, Panel, ProductIcon, StageDots, StatusBadge } from "@/components/admin/ui";
import { cancelBookingAction, closeChangeRequestAction, holdHotelAction, markIssuedAction, markRefundDoneAction, quoteCancellationAction, recheckSupplierAction, refundAndCloseAction, releaseHotelHoldAction, resendConfirmationAction, sendRefundAction, retrySupplierAction } from "@/lib/admin/actions/bookings";
import { cancellationOf } from "@/lib/booking/cancellation";
import { holdProblem, paidPending } from "@/lib/booking/service";
import { adminHref } from "@/lib/admin/path";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const b = await db.booking.findUnique({ where: { id }, select: { ref: true } });
  return { title: b ? `Booking ${b.ref}` : "Booking" };
}

const PAYMENT_EVENT: Record<string, string> = {
  SUCCESS: "Payment received",
  REFUNDED: "Payment refunded",
  SUPERSEDED: "Payment replaced: the booking was changed",
  CAPTURED_MISMATCH: "Payment didn't match: refund still to be sent",
};

type Ev = { at: Date; title: string; sub?: string; tone: "brand" | "positive" | "negative" | "neutral" | "attention"; icon: React.ReactNode };

export default async function BookingDetail({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const b = await db.booking.findUnique({
    where: { id },
    include: {
      payments: { orderBy: { createdAt: "asc" } },
      company: { select: { id: true, name: true, billingMode: true } },
      user: { select: { id: true, name: true, email: true, role: true } },
      traveller: { select: { name: true, email: true, employeeCode: true, department: true } },
      approvedBy: { select: { name: true } },
      changeRequests: { orderBy: { createdAt: "desc" } },
    },
  });
  if (!b) notFound();
  const [rule, journey] = await Promise.all([
    b.markupRuleId ? db.markupRule.findUnique({ where: { id: b.markupRuleId }, select: { id: true, name: true, markupType: true, value: true } }) : null,
    db.funnelSession.findFirst({ where: { bookingId: b.id }, include: { events: { orderBy: { createdAt: "asc" } } } }),
  ]);
  // TripJack refused it as a duplicate: which booking of ours is the other one?
  const twinRef = b.status === "FAILED" ? duplicateOf(b.failureReason) : null;
  const twin = twinRef ? await db.booking.findFirst({ where: { supplierRef: twinRef, id: { not: b.id } }, select: { id: true, ref: true, status: true } }) : null;
  const it = safeJson<Itinerary | null>(b.itinerary, null);
  const travellers = safeJson<Traveller[]>(b.travellers, []);
  const addons = safeJson<SelectedAddon[]>(b.addons, []);
  const violations = safeJson<string[]>(b.policyViolations, []);
  const gst = safeJson<{ gst?: { number: string; name: string } }>(b.gstDetails, {}).gst;
  const margin = marginOf(b);
  const heldPayment = b.payments.some((p) => p.status === "SUCCESS");
  // Older bookings only have the note. A customer's own words can end up in that text, so it doesn't count
  // while a refund is still marked as failed.
  const refundOpen = b.payments.some((p) => p.refundError && p.status === "SUCCESS") || !!cancellationOf(b)?.refundFailed;
  const refundVerified = !!b.refundVerifiedAt || (!refundOpen && cancellationOf(b)?.by !== "CUSTOMER" && (b.failureReason ?? "").includes(REFUND_MARK));
  const awaitingSupplier = paidPending(b);
  const canHold = it?.kind === "HOTEL" && !holdProblem(b, it);
  const held = it?.kind === "HOTEL" && it.held && !it.held.released ? it.held : null;
  // Money that arrived but didn't fit the booking and hasn't gone back yet.
  const heldMismatch = b.payments.some((p) => p.status === "CAPTURED_MISMATCH");
  const canCancel = !["CANCELLED", "REJECTED", "FAILED", "CANCELLING"].includes(b.status) && !awaitingSupplier;
  const cancelRec = cancellationOf(b);
  const quote = cancelRec?.state === "QUOTED" && cancelRec.quote && Date.now() - Date.parse(cancelRec.quote.at) < 30 * 60_000 ? cancelRec.quote : null;
  const refundIssues = b.payments.filter((p) => p.refundError && (p.status === "SUCCESS" || p.status === "CAPTURED_MISMATCH"));

  // Refunds nobody has approved yet.
  const due = dueRefunds(b.payments);
  // Sent, but the gateway gave no clear answer: only staff can settle these.
  const unclear = unclearRefunds(b.payments);

  // Status timeline
  const events: Ev[] = [{ at: b.createdAt, title: "Booking created", sub: `${b.channel === "CORPORATE" ? "Corporate" : "B2C"} · ${PRODUCT_SINGULAR[b.product]}`, tone: "brand", icon: <CircleDot className="h-3.5 w-3.5" /> }];
  if (violations.length) events.push({ at: b.createdAt, title: "Sent for approval", sub: violations.join(" · "), tone: "attention", icon: <Clock className="h-3.5 w-3.5" /> });
  if (b.approvedAt)
    events.push({
      at: b.approvedAt,
      title: b.status === "REJECTED" ? `Rejected by ${b.approvedBy?.name ?? "approver"}` : `Approved by ${b.approvedBy?.name ?? "approver"}`,
      tone: b.status === "REJECTED" ? "negative" : "positive",
      icon: b.status === "REJECTED" ? <XCircle className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />,
    });
  for (const p of b.payments) {
    events.push({ at: p.createdAt, title: `Payment started · ${money(p.amount)}`, sub: `${providerLabel(p.provider)} · ${p.merchantTxnId}`, tone: "neutral", icon: <CreditCard className="h-3.5 w-3.5" /> });
    if (p.status !== "INITIATED")
      events.push({
        at: p.updatedAt,
        title: PAYMENT_EVENT[p.status] ?? "Payment failed",
        sub: p.captured != null ? `${money(p.captured)} arrived but wasn't used: ${p.note ?? "it didn't fit the booking"}` : (p.method ?? undefined),
        tone: p.status === "SUCCESS" ? "positive" : p.status === "REFUNDED" ? "attention" : p.status === "SUPERSEDED" ? "neutral" : "negative",
        icon: p.status === "SUCCESS" ? <CheckCircle2 className="h-3.5 w-3.5" /> : p.status === "REFUNDED" ? <Undo2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />,
      });
  }
  const paidAt = Math.max(0, ...b.payments.filter((p) => p.status === "SUCCESS").map((p) => p.updatedAt.getTime()));
  if (b.status === "CONFIRMED") events.push({ at: new Date(Math.max(b.updatedAt.getTime(), paidAt + 1000)), title: "Confirmed with supplier", sub: b.pnr ? `PNR / confirmation ${b.pnr}` : undefined, tone: "positive", icon: <CheckCircle2 className="h-3.5 w-3.5" /> });
  if (["FAILED", "CANCELLED", "PAYMENT_FAILED"].includes(b.status))
    events.push({ at: b.updatedAt, title: STATUS_LABEL[b.status], sub: b.failureReason ?? undefined, tone: b.status === "CANCELLED" ? "neutral" : "negative", icon: b.status === "CANCELLED" ? <Ban className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" /> });
  events.sort((a, z) => a.at.getTime() - z.at.getTime());

  return (
    <div className="animate-fade-up">
      <PageHeader
        back={{ href: adminHref("/admin/bookings"), label: "All bookings" }}
        title={
          <span className="flex flex-wrap items-center gap-3">
            <span className="font-mono">{b.ref}</span>
            <StatusBadge status={b.status} />
            {b.channel === "CORPORATE" && <Badge tone="brand">Corporate</Badge>}
          </span>
        }
        sub={`${b.title} · created ${fmtDateTime(b.createdAt)}`}
        actions={
          <>
            {b.invoiceNo && (
              <Link href={`/booking/${b.id}/invoice`} target="_blank" className={buttonClass("outline", "sm")}>
                <FileText className="h-4 w-4" /> Invoice
              </Link>
            )}
            {b.status === "CONFIRMED" && (
              <ConfirmAction
                action={resendConfirmationAction}
                fields={{ id: b.id }}
                title="Send the confirmation again?"
                body={`We'll email the booking details and invoice link to ${b.contactEmail ?? "the contact email"}.`}
                confirmLabel="Send email"
              >
                <Mail className="h-4 w-4" /> Resend confirmation
              </ConfirmAction>
            )}
            {canHold && (
              <ConfirmAction
                action={holdHotelAction}
                fields={{ id: b.id }}
                title="Hold this room with the supplier?"
                body="TripJack keeps the room in these guests' names without payment until its deadline, then cancels it. The guest names can't be changed afterwards. Take payment before the deadline."
                confirmLabel="Hold room"
              >
                <Clock className="h-4 w-4" /> Hold room
              </ConfirmAction>
            )}
            {held && !heldPayment && (
              <ConfirmAction
                action={releaseHotelHoldAction}
                fields={{ id: b.id }}
                title="Release the held room?"
                body={`TripJack is holding this room until ${fmtDateTime(new Date(held.until))}. Releasing it cancels the reservation, and the customer has to search again.`}
                confirmLabel="Release room"
              >
                <Ban className="h-4 w-4" /> Release hold
              </ConfirmAction>
            )}
            {awaitingSupplier && b.product !== "INSURANCE" && (
              <ConfirmAction
                action={recheckSupplierAction}
                fields={{ id: b.id }}
                title="Check with the supplier again?"
                body={`We'll ask TripJack for the latest status of ${b.supplierRef ?? "this booking"}. If it's confirmed, the customer gets their confirmation email. If TripJack says it failed, the booking is closed and the refund waits for you to send. The app also checks this by itself every few minutes.`}
                confirmLabel="Check now"
              >
                <RefreshCw className="h-4 w-4" /> Check status
              </ConfirmAction>
            )}
            {awaitingSupplier && (
              <ConfirmAction
                action={markIssuedAction}
                fields={{ id: b.id }}
                title={b.product === "INSURANCE" ? "Mark the TripSafe policy as issued?" : "Mark as confirmed by the supplier?"}
                body={
                  b.product === "INSURANCE"
                    ? "Issue the policy on TripJack first, then enter the TripSafe ID here. The customer is emailed their confirmation."
                    : "Use this once the supplier has confirmed outside the app. Enter their confirmation number; the customer is emailed their confirmation."
                }
                confirmLabel="Mark as issued"
                reason={{ label: b.product === "INSURANCE" ? "TripSafe ID" : "Confirmation number", placeholder: b.product === "INSURANCE" ? "e.g. the TripSafe ID from TripJack" : "e.g. PNR or supplier reference" }}
              >
                <BadgeCheck className="h-4 w-4" /> Mark as issued
              </ConfirmAction>
            )}
            {b.status === "FAILED" && (
              <ConfirmAction
                action={retrySupplierAction}
                fields={{ id: b.id }}
                title="Retry the supplier booking?"
                body={heldPayment ? `We'll try to book ${b.title} with ${b.supplier} again using the payment we're holding. If it fails again, the refund waits here for you to send.` : "The payment for this booking has already been refunded, so it can't be retried."}
                confirmLabel="Retry booking"
                disabled={!heldPayment}
              >
                <RefreshCw className="h-4 w-4" /> Retry supplier
              </ConfirmAction>
            )}
            {(heldMismatch || due.length > 0 || unclear.length > 0 || (["FAILED", "CANCELLED"].includes(b.status) && b.payments.length > 0 && !refundVerified)) && (
              <ConfirmAction
                action={markRefundDoneAction}
                fields={{ id: b.id }}
                title="Mark the refund as done?"
                body={
                  (heldMismatch || due.length > 0 || unclear.length > 0) && !["FAILED", "CANCELLED"].includes(b.status)
                    ? "Confirm you've already sent the refund shown on this page yourself, on the gateway dashboard. The booking itself stays as it is."
                    : "Confirm you've checked the refund reached the customer (gateway dashboard or wallet ledger). This adds a note to the booking and marks any held payment as refunded."
                }
                confirmLabel="Mark refund done"
                reason={{ label: "Reference (optional)", placeholder: "e.g. Razorpay refund ID or UTR" }}
              >
                <Undo2 className="h-4 w-4" /> Mark refund done
              </ConfirmAction>
            )}
            {awaitingSupplier && (
              <ConfirmAction
                action={refundAndCloseAction}
                fields={{ id: b.id }}
                tone="danger"
                variant="outline"
                className="border-rose-200 text-rose-600 hover:border-rose-300 hover:bg-rose-50"
                title={`Close ${b.ref} and refund it?`}
                body="Use this only when the supplier won't confirm it. Check TripJack first that no ticket or booking exists, because the booking is closed. The full refund then waits here until you press Send refund."
                confirmLabel="Close booking"
                reason={{ label: "Reason", placeholder: "e.g. TripJack confirmed the booking failed" }}
              >
                <Undo2 className="h-4 w-4" /> Close and refund
              </ConfirmAction>
            )}
            {canCancel && b.status === "CONFIRMED" && !quote && (
              <ConfirmAction
                action={quoteCancellationAction}
                fields={{ id: b.id }}
                variant="outline"
                className="border-rose-200 text-rose-600 hover:border-rose-300 hover:bg-rose-50"
                title="Get the cancellation charges?"
                body={`We'll ask ${b.supplier} what they keep if ${b.title} is cancelled now. Nothing is cancelled yet; you'll see the refund before you confirm.`}
                confirmLabel="Get charges"
              >
                <Ban className="h-4 w-4" /> Cancel booking
              </ConfirmAction>
            )}
            {canCancel && b.status === "CONFIRMED" && quote && (
              <ConfirmAction
                action={cancelBookingAction}
                fields={{ id: b.id }}
                tone="danger"
                variant="outline"
                className="border-rose-200 text-rose-600 hover:border-rose-300 hover:bg-rose-50"
                title={`Cancel ${b.ref}?`}
                body={
                  <>
                    {b.supplier} keeps {money(quote.supplierCharges)}. The booking fee of {money(quote.bookingFee)}
                    {quote.insuranceKept ? `, the issued insurance of ${money(quote.insuranceKept)}` : ""}
                    {quote.ourFee ? ` and our cancellation fee of ${money(quote.ourFee)}` : ""} aren't refunded, so the customer gets <b>{money(quote.refund)}</b> back.
                    {quote.estimate ? " The airline confirms the final figure; the refund follows the airline's figure unless you change it below." : ""} The refund isn't sent until you press Send refund.
                    {quote.message ? <span className="mt-1 block text-xs text-amber-700">{quote.message}</span> : null} This can&apos;t be undone.
                  </>
                }
                confirmLabel="Cancel booking"
                input={{ name: "refund", label: "Refund to customer (₹)", defaultValue: "", inputMode: "numeric", hint: `Leave empty to refund ${quote.estimate ? "what the airline settles" : money(quote.refund)}. Most you can refund: ${money(quote.held)}.` }}
                reason={{ label: "Reason", placeholder: "e.g. Customer requested by phone" }}
              >
                <Ban className="h-4 w-4" /> Cancel · refund {money(quote.refund)}
              </ConfirmAction>
            )}
            {canCancel && b.status !== "CONFIRMED" && (
              <ConfirmAction
                action={cancelBookingAction}
                fields={{ id: b.id }}
                tone="danger"
                variant="outline"
                className="border-rose-200 text-rose-600 hover:border-rose-300 hover:bg-rose-50"
                title={`Cancel ${b.ref}?`}
                body="This booking hasn't been paid for, so nothing will be refunded. This can't be undone."
                confirmLabel="Cancel booking"
                reason={{ label: "Reason", placeholder: "e.g. Customer requested by phone" }}
              >
                <Ban className="h-4 w-4" /> Cancel booking
              </ConfirmAction>
            )}
          </>
        }
      />

      {b.changeRequests.length > 0 && (
        <div className="mb-5 space-y-2">
          {b.changeRequests.map((cr) => {
            const d = safeJson<{ date?: string; returnDate?: string | null; note?: string }>(cr.details, {});
            return (
              <div key={cr.id} className={`flex flex-wrap items-center gap-3 rounded-2xl border px-4 py-3 text-sm ${cr.status === "OPEN" ? "border-amber-200 bg-amber-50 text-amber-950" : "border-ink-100 bg-white text-ink-600"}`}>
                <div className="min-w-0 flex-1">
                  <span className="font-semibold">{cr.status === "OPEN" ? "Customer asked for new dates: " : `Date change ${cr.status === "DONE" ? "done" : "declined"}: `}</span>
                  {d.date ? fmtDate(d.date) : ""}
                  {d.returnDate ? ` to ${fmtDate(d.returnDate)}` : ""}
                  {d.note ? ` · "${d.note}"` : ""}
                  <span className="block text-xs opacity-75">Asked {fmtDateTime(cr.createdAt)}{cr.staffNote ? ` · ${cr.staffNote}` : ""}</span>
                </div>
                {cr.status === "OPEN" && (
                  <div className="flex gap-2">
                    <ConfirmAction action={closeChangeRequestAction} fields={{ id: cr.id, status: "DONE" }} title="Mark this change as done?" body="Do this after you've changed the booking with the supplier and taken any extra payment." confirmLabel="Mark done">
                      Done
                    </ConfirmAction>
                    <ConfirmAction action={closeChangeRequestAction} fields={{ id: cr.id, status: "DECLINED" }} title="Decline this change?" body="Write a short note and we'll email it to the customer. Leave it empty to close without an email." confirmLabel="Decline" reason={{ label: "Note to the customer (optional)", placeholder: "e.g. The hotel is full on those dates" }}>
                      Decline
                    </ConfirmAction>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {due.map((p) => (
        <div key={p.id} className="mb-5 flex flex-wrap items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          <div className="min-w-0 flex-1">
            <span className="font-semibold">{money2(p.refundDue)} waits for your approval. </span>
            {p.captured != null ? `This payment wasn't used: ${p.note ?? "it didn't fit the booking"}.` : `Nothing has been sent to the customer yet. They paid ${money2(p.amount)}${p.refunded > 0 ? `, and ${money2(p.refunded)} has gone back already` : ""}.`}
            <span className="block text-xs opacity-75">{providerLabel(p.provider)} · {p.merchantTxnId}</span>
          </div>
          <ConfirmAction
            action={sendRefundAction}
            fields={{ paymentId: p.id, amount: String(p.refundDue) }}
            tone="danger"
            title={`Send ${money2(p.refundDue)} back?`}
            body={`${providerLabel(p.provider)} returns ${money2(p.refundDue)} to the way the customer paid, and we email them. This can't be undone. If you've already refunded it on the gateway dashboard, use Mark refund done instead.`}
            confirmLabel="Send refund"
          >
            <Undo2 className="h-4 w-4" /> Send refund
          </ConfirmAction>
        </div>
      ))}

      {refundIssues.length > 0 && (
        <div className="mb-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">
          <span className="font-semibold">A refund didn&apos;t go through: </span>
          {refundIssues.map((p) => p.refundError).join(" · ")}
          <span className="mt-1 block text-xs opacity-80">{due.length > 0 ? "Press Send refund to try again, or refund it on the gateway dashboard and use Mark refund done." : "Check the gateway dashboard and refund it there if it hasn't gone back, then use Mark refund done."}</span>
        </div>
      )}
      {cancelRec && cancelRec.state !== "QUOTED" && cancelRec.quote && (
        <div className="mb-5 rounded-2xl border border-ink-200 bg-white px-4 py-3 text-sm text-ink-700">
          <span className="font-semibold">
            {cancelRec.state === "SENDING" ? "Cancellation being sent: " : cancelRec.state === "REFUNDING" ? "Cancelled, refund being sent: " : cancelRec.state === "SUBMITTED" ? "Cancellation with the supplier: " : cancelRec.state === "REJECTED" ? "Cancellation rejected: " : "Cancellation settled: "}
          </span>
          {cancelRec.state === "SENDING" || cancelRec.state === "REFUNDING"
            ? "this takes a few seconds. If it stays like this, check it on TripJack and the gateway dashboard."
            : cancelRec.state === "SUBMITTED"
            ? `sent ${cancelRec.submittedAt ? fmtDateTime(new Date(cancelRec.submittedAt)) : ""}${cancelRec.amendmentId ? ` (amendment ${cancelRec.amendmentId})` : ""}. Expected refund ${money(cancelRec.refundOverride ?? cancelRec.quote.refund)}; it waits here for you to send once the supplier settles.`
            : cancelRec.state === "REJECTED"
              ? cancelRec.message || "The supplier didn't accept it. The booking is still confirmed."
              : `supplier kept ${money(cancelRec.quote.supplierCharges)}, customer refunded ${money(cancelRec.refunded ?? 0)}${cancelRec.refundFailed ? `, ${money(cancelRec.refundFailed)} still to refund` : ""}.`}
        </div>
      )}
      {held && (
        <div className="mb-5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          {heldPayment ? "This room was held before payment." : Date.parse(held.until) > Date.now() ? `Room held by the supplier until ${fmtDateTime(new Date(held.until))}. Take payment before then.` : "The hold on this room has run out. The customer has to search again."}
        </div>
      )}
      {b.failureReason && b.status !== "CONFIRMED" && (
        <div className={cn("mb-5 rounded-2xl border px-4 py-3 text-sm", b.status === "CANCELLED" ? "border-ink-200 bg-white text-ink-700" : "border-rose-200 bg-rose-50 text-rose-900")}>
          <span className="font-semibold">{b.status === "CANCELLED" ? "Cancellation note: " : "What went wrong: "}</span>
          {b.failureReason}
          {twinRef && (
            <span className="mt-1 block">
              {twin ? (
                <>
                  {twinRef} is <Link href={adminHref(`/admin/bookings/${twin.id}`)} className="font-semibold underline">{twin.ref}</Link> ({STATUS_LABEL[twin.status] ?? twin.status}).{" "}
                  {twin.status === "CONFIRMED" ? "The traveller already has that ticket, so this payment can go back." : "Check it on TripJack before you refund either booking: a ticket may exist there."}
                </>
              ) : (
                <>No other booking here has the reference {twinRef}. Look it up on TripJack before you refund.</>
              )}
            </span>
          )}
          {b.status === "FAILED" && (
            <span className="mt-1 block text-xs opacity-80">
              {heldPayment ? "The customer's payment is still held — retry the supplier booking or send the refund." : refundVerified ? "Refund verified." : b.payments.length ? "A refund was sent. Verify it reached the customer, then mark it done." : "No payment was taken."}
            </span>
          )}
        </div>
      )}

      <div className="grid gap-5 xl:grid-cols-3">
        <div className="min-w-0 space-y-5 xl:col-span-2">
          <Panel title="Itinerary" action={<ProductIcon product={b.product} />}>
            {it ? <ItineraryView it={it} /> : <p className="text-sm text-ink-500">No itinerary snapshot stored.</p>}
          </Panel>

          <Panel title="Travellers & contact">
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[520px] text-sm">
                <thead>
                  <tr className="text-left text-[11px] font-bold uppercase tracking-wider text-ink-500">
                    <th className="pb-2 pr-4">#</th>
                    <th className="pb-2 pr-4">Name</th>
                    <th className="pb-2 pr-4">Type</th>
                    <th className="pb-2 pr-4">DOB</th>
                    <th className="pb-2 pr-4">Passport</th>
                    <th className="pb-2">Add-ons</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink-100">
                  {travellers.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-4 text-ink-400">
                        Traveller details not entered yet.
                      </td>
                    </tr>
                  )}
                  {travellers.map((t, i) => {
                    const mine = addons.filter((a) => a.traveller === i);
                    return (
                      <tr key={i}>
                        <td className="py-2.5 pr-4 text-ink-400 tabular">{i + 1}</td>
                        <td className="py-2.5 pr-4 font-semibold text-ink-900">
                          {t.title} {t.firstName} {t.lastName}
                        </td>
                        <td className="py-2.5 pr-4 text-ink-600">{String(t.type ?? "").charAt(0) + String(t.type ?? "").slice(1).toLowerCase()}</td>
                        <td className="py-2.5 pr-4 text-ink-600">{t.dob ? fmtDate(t.dob, { day: "numeric", month: "short", year: "numeric" }) : "—"}</td>
                        <td className="py-2.5 pr-4 font-mono text-xs text-ink-600">{t.passportNo ? `••••${String(t.passportNo).slice(-4)}` : t.pan ? `PAN ••••${String(t.pan).slice(-4)}` : "—"}</td>
                        <td className="py-2.5 text-xs text-ink-600">{mine.length ? mine.map((a) => a.label).join(", ") : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="mt-5 grid gap-3 border-t border-ink-100 pt-5 sm:grid-cols-3">
              <ContactItem icon={<UserRound className="h-4 w-4" />} label="Contact" value={b.contactName} />
              <ContactItem icon={<Mail className="h-4 w-4" />} label="Email" value={b.contactEmail} href={b.contactEmail ? `mailto:${b.contactEmail}` : undefined} />
              <ContactItem icon={<Phone className="h-4 w-4" />} label="Mobile" value={b.contactPhone} href={b.contactPhone ? `tel:${b.contactPhone}` : undefined} />
            </div>
            {(b.company || b.user) && (
              <div className="mt-4 flex flex-wrap gap-2 text-sm">
                {b.company && (
                  <Link href={adminHref(`/admin/corporates/${b.company.id}`)} className="inline-flex items-center gap-2 rounded-xl bg-brand-50 px-3 py-2 font-medium text-brand-700 hover:bg-brand-100">
                    <Building2 className="h-4 w-4" /> {b.company.name} · {b.company.billingMode.toLowerCase()} billing
                  </Link>
                )}
                {b.user && b.user.role === "CUSTOMER" && (
                  <Link href={adminHref(`/admin/customers/${b.user.id}`)} className="inline-flex items-center gap-2 rounded-xl bg-ink-50 px-3 py-2 font-medium text-ink-700 hover:bg-ink-100">
                    <UserRound className="h-4 w-4" /> Booked by {b.user.name}
                  </Link>
                )}
                {b.traveller && b.channel === "CORPORATE" && (
                  <span className="inline-flex items-center gap-2 rounded-xl bg-ink-50 px-3 py-2 text-ink-700">
                    Traveller: {b.traveller.name}
                    {b.traveller.employeeCode ? ` · ${b.traveller.employeeCode}` : ""}
                    {b.traveller.department ? ` · ${b.traveller.department}` : ""}
                  </span>
                )}
              </div>
            )}
            {gst && (
              <p className="mt-3 text-xs text-ink-500">
                GST invoice to <span className="font-semibold text-ink-700">{gst.name}</span> · GSTIN <span className="font-mono">{gst.number}</span>
              </p>
            )}
          </Panel>

          <Panel title="Payments" bodyClass="px-0 pb-1">
            {b.payments.length === 0 ? (
              <p className="px-5 pb-4 text-sm text-ink-400">No payment attempts yet.</p>
            ) : (
              <div className="relative overflow-x-auto">
                <table className="w-full min-w-[640px] text-sm">
                  <thead>
                    <tr className="border-y border-ink-100 bg-ink-50/70 text-left text-[11px] font-bold uppercase tracking-wider text-ink-500">
                      <th className="px-5 py-2.5">Provider</th>
                      <th className="px-3 py-2.5">Merchant txn</th>
                      <th className="px-3 py-2.5">Gateway ID</th>
                      <th className="px-3 py-2.5">Method</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-5 py-2.5 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink-100">
                    {b.payments.map((p) => (
                      <tr key={p.id}>
                        <td className="px-5 py-3 font-semibold text-ink-900">
                          {providerLabel(p.provider)}
                          <span className="block text-[11px] font-normal text-ink-400">{fmtDateTime(p.createdAt)}</span>
                        </td>
                        <td className="px-3 py-3 font-mono text-xs text-ink-700">{p.merchantTxnId}</td>
                        <td className="px-3 py-3 font-mono text-xs text-ink-500">{p.gid ?? "—"}</td>
                        <td className="px-3 py-3 text-ink-600">{p.method ?? "—"}</td>
                        <td className="px-3 py-3">
                          <Badge tone={p.status === "SUCCESS" ? "positive" : p.status === "FAILED" || p.status === "CAPTURED_MISMATCH" ? "negative" : p.status === "REFUNDED" ? "attention" : "neutral"}>
                            {p.status === "CAPTURED_MISMATCH" ? "Didn't match" : p.status === "SUPERSEDED" ? "Replaced" : p.status.charAt(0) + p.status.slice(1).toLowerCase()}
                          </Badge>
                        </td>
                        <td className="px-5 py-3 text-right font-semibold text-ink-900 tabular">{money2(p.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          <Panel
            title="Customer journey"
            sub={journey ? `${journey.device ?? "Unknown device"} · started ${fmtDateTime(journey.startedAt)}` : undefined}
            action={
              journey && (
                <Link href={adminHref(`/admin/funnels/${journey.id}`)} className="inline-flex items-center gap-1 text-sm font-semibold text-brand-600 hover:text-brand-700">
                  Full journey <ArrowRight className="h-4 w-4" />
                </Link>
              )
            }
          >
            {!journey ? (
              <p className="text-sm text-ink-400">No funnel journey is linked to this booking (e.g. created before tracking, or by a corporate booker).</p>
            ) : (
              <>
                <StageDots stage={journey.stage} completed={journey.completed} />
                <p className="mt-2 text-xs text-ink-500">
                  Furthest step: <span className="font-semibold text-ink-700">{STAGE_LABEL[journey.stage]}</span>
                  {journey.searchLabel ? ` · searched ${journey.searchLabel}` : ""}
                </p>
                {journey.events.length === 0 && <p className="mt-4 text-sm text-ink-400">No step-by-step events were recorded for this journey.</p>}
                <ol className="mt-4 space-y-3">
                  {journey.events.map((e) => (
                    <li key={e.id} className="flex gap-3 text-sm">
                      <span className="w-20 shrink-0 text-xs text-ink-400 tabular">{fmtDate(e.createdAt, { hour: "2-digit", minute: "2-digit" })}</span>
                      <span className="min-w-0">
                        <span className="font-semibold text-ink-800">{STAGE_LABEL[e.stage] ?? e.stage}</span>
                        {e.detail && <span className="block truncate text-xs text-ink-500">{e.detail}</span>}
                      </span>
                    </li>
                  ))}
                </ol>
              </>
            )}
          </Panel>
        </div>

        <div className="min-w-0 space-y-5">
          <Panel title="Pricing & margin">
            <dl className="space-y-2.5 text-sm">
              <Row k="Supplier fare (net)" v={money2(b.supplierFare)} />
              <Row
                k={
                  <span>
                    Markup
                    <span className="block text-xs font-normal text-ink-400">
                      {rule ? (
                        <Link href={adminHref(`/admin/markups/${rule.id}`)} className="text-brand-600 hover:underline">
                          {rule.name} ({rule.markupType === "PERCENT" ? `${rule.value}%` : money(rule.value)})
                        </Link>
                      ) : b.markup ? (
                        "Rule no longer exists"
                      ) : (
                        "No rule matched"
                      )}
                    </span>
                  </span>
                }
                v={money2(b.markup)}
              />
              {b.addonsTotal > 0 && <Row k="Add-ons (baggage, meals, seats)" v={money2(b.addonsTotal)} />}
              {b.insuranceTotal > 0 && (
                <Row
                  k={(() => {
                    const c = safeJson<{ plan: { name: string }; net: number; status: string; reason?: string } | null>(b.insurance, null);
                    return c ? `TripSafe ${c.plan.name} (net ${money2(c.net)}) · ${coverStatus(c as Parameters<typeof coverStatus>[0])}${c.reason && c.status === "FAILED" ? ` · ${c.reason}` : ""}` : "Travel insurance";
                  })()}
                  v={money2(b.insuranceTotal)}
                />
              )}
              <Row k="Convenience fee" v={money2(b.convenienceFee)} />
              <Row k="GST on fee & markup" v={money2(b.gstOnFee)} />
              {b.discount > 0 && <Row k={`Discount${b.promoCode ? ` · ${b.promoCode}` : ""}`} v={`−${money2(b.discount)}`} className="text-emerald-700" />}
              <div className="!mt-4 flex items-center justify-between border-t border-ink-100 pt-3">
                <dt className="font-bold text-ink-900">Customer paid</dt>
                <dd className="text-lg font-extrabold text-ink-900 tabular">{money(b.total)}</dd>
              </div>
            </dl>
            <div className={cn("mt-4 rounded-xl p-4", margin >= 0 ? "bg-emerald-50" : "bg-rose-50")}>
              <div className="flex items-center justify-between">
                <span className={cn("text-sm font-semibold", margin >= 0 ? "text-emerald-800" : "text-rose-800")}>Net margin</span>
                <span className={cn("text-lg font-extrabold tabular", margin >= 0 ? "text-emerald-700" : "text-rose-700")}>{signed(margin)}</span>
              </div>
              <p className={cn("mt-1 text-xs", margin >= 0 ? "text-emerald-700/80" : "text-rose-700/80")}>
                Markup {money(b.markup)} + fee {money(b.convenienceFee)} − discount {money(b.discount)}
                {b.total ? ` · ${((margin / b.total) * 100).toFixed(1)}% of total` : ""}
                {b.status !== "CONFIRMED" ? " · not earned (booking not confirmed)" : ""}
              </p>
            </div>
          </Panel>

          <Panel title="Supplier">
            <Dl
              cols={1}
              items={[
                ["Supplier", <span key="s">{b.supplier === "TRIPJACK" ? "TripJack (live)" : b.supplier === "MOCK" ? "Sandbox" : b.supplier}</span>],
                ["Supplier reference", <span key="r" className="font-mono">{b.supplierRef ?? "—"}</span>],
                [b.product === "FLIGHT" ? "PNR" : "Confirmation no.", <span key="p" className="font-mono">{b.pnr ?? "—"}</span>],
                ...(b.product === "FLIGHT" ? ([["Ticket numbers", <span key="t" className="font-mono">{b.ticketNumbers ?? "—"}</span>]] as [string, React.ReactNode][]) : []),
                ["Invoice", b.invoiceNo ?? "—"],
              ]}
            />
          </Panel>

          <Panel title="Timeline">
            <ol className="relative space-y-4 before:absolute before:bottom-2 before:left-[13px] before:top-2 before:w-px before:bg-ink-100">
              {events.map((e, i) => (
                <li key={i} className="relative flex gap-3">
                  <span
                    className={cn(
                      "relative z-10 grid h-7 w-7 shrink-0 place-items-center rounded-full ring-4 ring-white",
                      { brand: "bg-brand-50 text-brand-600", positive: "bg-emerald-50 text-emerald-600", negative: "bg-rose-50 text-rose-600", neutral: "bg-ink-100 text-ink-500", attention: "bg-amber-50 text-amber-600" }[e.tone],
                    )}
                  >
                    {e.icon}
                  </span>
                  <div className="min-w-0 pt-0.5">
                    <p className="text-sm font-semibold text-ink-900">{e.title}</p>
                    {e.sub && <p className="break-words text-xs text-ink-500">{e.sub}</p>}
                    <p className="mt-0.5 text-[11px] text-ink-400">
                      {fmtDateTime(e.at)} · {timeAgo(e.at)}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </Panel>
        </div>
      </div>
    </div>
  );
}

function providerLabel(p: string) {
  return p === "RAZORPAY" ? "Razorpay" : p === "PHONEPE" ? "PhonePe" : p === "PAYGLOCAL" ? "PayGlocal" : p === "MOCK" ? "Sandbox gateway" : p === "WALLET" ? "Company wallet" : p === "CREDIT" ? "Credit line" : p;
}

function Row({ k, v, className }: { k: React.ReactNode; v: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex items-start justify-between gap-4", className)}>
      <dt className="text-ink-600">{k}</dt>
      <dd className="font-medium text-ink-900 tabular">{v}</dd>
    </div>
  );
}

function ContactItem({ icon, label, value, href }: { icon: React.ReactNode; label: string; value: string | null; href?: string }) {
  const inner = (
    <>
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-ink-50 text-ink-500">{icon}</span>
      <span className="min-w-0">
        <span className="block text-xs text-ink-500">{label}</span>
        <span className="block truncate text-sm font-semibold text-ink-900">{value ?? "—"}</span>
      </span>
    </>
  );
  return href ? (
    <a href={href} className="flex items-center gap-3 rounded-xl hover:bg-ink-50">
      {inner}
    </a>
  ) : (
    <div className="flex items-center gap-3">{inner}</div>
  );
}

const CAB_TRIP_NAME: Record<string, string> = { AIRPORT: "Airport transfer", ONEWAY: "Outstation one-way", ROUND: "Outstation round trip", HOURLY: "Local (hourly)" };

function ItineraryView({ it }: { it: Itinerary }) {
  if (it.kind === "FLIGHT") {
    const pax = it.search.pax;
    return (
      <div>
        <div className="space-y-3">
          {it.option.segments.map((s, i) => (
            <div key={s.id}>
              <div className="flex flex-wrap items-center gap-4 rounded-xl border border-ink-100 p-4">
                <div className="flex items-center gap-2.5">
                  <span className="grid h-9 w-9 place-items-center rounded-lg bg-brand-50 text-brand-600">
                    <Plane className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-ink-900">{s.airlineName}</p>
                    <p className="font-mono text-xs text-ink-500">
                      {s.flightNo}
                      {s.aircraft ? ` · ${s.aircraft}` : ""}
                    </p>
                  </div>
                </div>
                <div className="flex flex-1 items-center justify-center gap-4">
                  <div className="text-right">
                    <p className="text-lg font-bold text-ink-900 tabular">{fmtTime(s.depart)}</p>
                    <p className="text-xs text-ink-500">
                      {s.from} {terminalLabel(s.fromTerminal) ? `· ${terminalLabel(s.fromTerminal)}` : ""}
                    </p>
                  </div>
                  <div className="flex min-w-24 flex-col items-center text-[11px] text-ink-400">
                    {minutesToDuration(s.durationMin)}
                    <span className="my-1 h-px w-full bg-ink-200" />
                    {fmtDate(s.depart.slice(0, 10))}
                  </div>
                  <div>
                    <p className="text-lg font-bold text-ink-900 tabular">{fmtTime(s.arrive)}</p>
                    <p className="text-xs text-ink-500">
                      {s.to} {terminalLabel(s.toTerminal) ? `· ${terminalLabel(s.toTerminal)}` : ""}
                    </p>
                  </div>
                </div>
              </div>
              {s.layoverMin ? <p className="py-1.5 text-center text-xs text-amber-700">Layover {minutesToDuration(s.layoverMin)} in {s.toCity}</p> : null}
              {i < it.option.segments.length - 1 && !s.layoverMin && <div className="h-2" />}
            </div>
          ))}
        </div>
        <div className="mt-4">
          <Dl
            cols={3}
            items={[
              ["Fare", `${it.fare.fareType} · ${CABIN_LABEL[it.fare.cabin]}`],
              ["Passengers", `${pax.adults} adult${pax.adults > 1 ? "s" : ""}${pax.children ? `, ${pax.children} child` : ""}${pax.infants ? `, ${pax.infants} infant` : ""}`],
              ["Baggage", `${it.fare.cabinBaggage} cabin · ${it.fare.checkinBaggage} check-in`],
              ["Refundable", it.fare.refundable ? `Yes${it.fare.cancelFee ? ` · fee ${money(it.fare.cancelFee)}` : ""}` : "No"],
              ["Trip", it.search.legs ? `Multi-city · ${tripRoute(it.search.legs)}` : it.search.returnDate ? `Round trip · returns ${fmtDate(it.search.returnDate)}` : "One way"],
              ["Price change", it.priceChanged ? `${money(it.priceChanged.from)} → ${money(it.priceChanged.to)}` : "None"],
            ]}
          />
        </div>
      </div>
    );
  }
  if (it.kind === "HOTEL") {
    return (
      <div>
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-accent-50 text-accent-600">
            <BedDouble className="h-5 w-5" />
          </span>
          <div>
            <p className="font-bold text-ink-900">{it.hotel.name}</p>
            <p className="text-sm text-ink-500">
              {"★".repeat(it.hotel.stars)} · {it.hotel.area}, {CITY_BY_CODE[it.search.city]?.name ?? it.hotel.city}
            </p>
          </div>
        </div>
        <div className="mt-4">
          <Dl
            cols={3}
            items={[
              ["Check-in", fmtDate(it.search.checkIn, { weekday: "short", day: "numeric", month: "short", year: "numeric" })],
              ["Check-out", fmtDate(it.search.checkOut, { weekday: "short", day: "numeric", month: "short", year: "numeric" })],
              ["Nights", it.nights],
              ["Room", it.room.roomName],
              ["Meal plan", it.room.meal],
              ["Rooms & guests", `${it.search.rooms.length} room · ${it.search.rooms.reduce((a, r) => a + r.adults + r.children, 0)} guests${it.search.rooms.some((r) => r.childAges?.length) ? ` · children aged ${it.search.rooms.flatMap((r) => r.childAges ?? []).join(", ")}` : ""}`],
              ["Cancellation", it.cancellation],
              ["Refundable", it.room.refundable ? "Yes" : "No"],
              ["Per night (net)", money(it.room.perNight)],
            ]}
          />
        </div>
      </div>
    );
  }
  if (it.kind === "CAB") {
    return (
      <div>
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-600">
            <Car className="h-5 w-5" />
          </span>
          <div>
            <p className="font-bold text-ink-900">
              {it.search.from}
              {it.search.to ? ` → ${it.search.to}` : ""}
            </p>
            <p className="text-sm text-ink-500">
              {it.cab.label ? `${it.cab.label} · ` : ""}
              {it.cab.model} · {it.cab.seats} seats
            </p>
          </div>
        </div>
        <div className="mt-4">
          <Dl
            cols={3}
            items={[
              ["Pickup", `${fmtDate(it.search.date)}, ${it.search.time}`],
              ...(it.search.returnDate ? [["Return pickup", `${fmtDate(it.search.returnDate)}, ${it.search.returnTime ?? it.search.time}`] as [string, string]] : []),
              ["Trip type", CAB_TRIP_NAME[it.search.tripType] ?? it.search.tripType],
              ["Passengers", String(it.search.pax ?? 1)],
              ["Distance", `${it.cab.distanceKm} km · ~${minutesToDuration(it.cab.durationMin)}`],
              ["Supplier", it.cab.vendor],
              ["Free cancellation", it.cab.freeCancelHours >= 0 ? `Up to ${it.cab.freeCancelHours}h before` : "Non-refundable"],
              ...(it.notes?.flightNo ? [["Flight", it.notes.flightNo] as [string, string]] : []),
              ...(it.notes?.request ? [["Special request", it.notes.request] as [string, string]] : []),
              ["Includes", it.cab.inclusions.slice(0, 3).join(", ")],
            ]}
          />
        </div>
      </div>
    );
  }
  return (
    <div>
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-sky-50 text-sky-600">
          <ShieldCheck className="h-5 w-5" />
        </span>
        <div>
          <p className="font-bold text-ink-900">{it.plan.name}</p>
          <p className="text-sm text-ink-500">
            {it.plan.product ? `${it.plan.product} · ` : ""}
            {it.plan.insurer} · in-patient cover {it.plan.sumInsuredLabel ?? money(it.plan.sumInsured)}
          </p>
        </div>
      </div>
      <div className="mt-4">
        <Dl
          cols={3}
          items={[
            ["Destination", it.search.destination],
            ["Cover", `${fmtDate(it.search.startDate)} – ${fmtDate(it.search.endDate)}`],
            ["Travellers", `${it.search.travellers} (ages ${it.search.ages.join(", ")})`],
            ["Trip type", it.search.tripType === "DOMESTIC" ? "Domestic" : "International"],
            ["Highlights", it.plan.highlights.slice(0, 2).join(", ")],
          ]}
        />
      </div>
    </div>
  );
}
