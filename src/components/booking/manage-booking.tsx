"use client";
import { forCustomer } from "@/lib/site/customer-text";
import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Ban, CalendarClock, CheckCircle2, Loader2 } from "lucide-react";
import { Alert, Button, Field, Input, Textarea } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { cancelMyBookingAction, quoteMyCancellationAction, requestDateChangeAction, type QuoteState } from "@/app/actions/manage-booking";
import { money } from "@/lib/format";

/** Cancel (with the refund shown first) and ask for a date change, on the customer's booking page. */
export function ManageBooking({
  bookingId,
  product,
  cancelBlock,
  canChange,
  twoDates,
  openChange,
}: {
  bookingId: string;
  product: string;
  cancelBlock: string | null;
  canChange: boolean;
  twoDates: boolean;
  openChange?: string | null;
}) {
  const [mode, setMode] = useState<"idle" | "cancel" | "change">("idle");
  return (
    <div className="mt-4 space-y-3">
      {mode === "idle" && (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
          {canChange && (
            <Button variant="outline" onClick={() => setMode("change")} disabled={!!openChange}>
              <CalendarClock className="h-4 w-4" /> {openChange ? "Date change requested" : "Change dates"}
            </Button>
          )}
          {cancelBlock ? (
            <p className="rounded-xl bg-ink-50 px-3 py-2.5 text-xs text-ink-500">{cancelBlock}</p>
          ) : (
            <Button variant="outline" className="text-rose-700 hover:border-rose-200 hover:bg-rose-50" onClick={() => setMode("cancel")}>
              <Ban className="h-4 w-4" /> Cancel booking
            </Button>
          )}
        </div>
      )}
      {openChange && mode === "idle" && <p className="text-xs text-ink-500">{openChange}</p>}
      {mode === "cancel" && <CancelFlow bookingId={bookingId} product={product} onClose={() => setMode("idle")} />}
      {mode === "change" && <ChangeForm bookingId={bookingId} product={product} twoDates={twoDates} onClose={() => setMode("idle")} />}
    </div>
  );
}

function CancelFlow({ bookingId, product, onClose }: { bookingId: string; product: string; onClose: () => void }) {
  const router = useRouter();
  const [quote, setQuote] = useState<QuoteState | null>(null);
  const [reason, setReason] = useState("");
  const [result, setResult] = useState<{ error?: string; done?: string } | null>(null);
  const [loading, start] = useTransition();

  useEffect(() => {
    start(async () => setQuote(await quoteMyCancellationAction(bookingId)));
  }, [bookingId]);

  if (!quote) {
    return (
      <p className="flex items-center gap-2 rounded-xl bg-ink-50 px-3 py-3 text-sm text-ink-600">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Getting the {product === "FLIGHT" ? "airline's" : product === "HOTEL" ? "hotel's" : "operator's"} cancellation charges…
      </p>
    );
  }
  if (!quote.ok) {
    return (
      <div className="space-y-2">
        <Alert tone="error">{quote.error}</Alert>
        <Button variant="ghost" size="sm" onClick={onClose}>Back</Button>
      </div>
    );
  }
  if (result?.done) {
    return (
      <Alert tone="success" title="Cancellation sent">
        {result.done}
      </Alert>
    );
  }
  const p = quote.preview;
  const rows: [string, number][] = [
    ["You paid", p.held],
    [product === "FLIGHT" ? "Airline cancellation charges" : product === "HOTEL" ? "Hotel cancellation charges" : "Cancellation charges", -p.supplierCharges],
    ["Booking fee (not refundable)", -p.bookingFee],
    ...(p.insuranceKept > 0 ? ([["Travel insurance (stays valid)", -p.insuranceKept]] as [string, number][]) : []),
    ...(p.ourFee > 0 ? ([["Max Travel cancellation fee", -p.ourFee]] as [string, number][]) : []),
  ];
  return (
    <div className="space-y-3 rounded-xl border border-rose-100 bg-rose-50/50 p-4">
      <p className="text-sm font-bold text-ink-900">If you cancel now</p>
      <dl className="space-y-1.5 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-3">
            <dt className="text-ink-600">{k}</dt>
            <dd className="font-medium text-ink-800">{v < 0 ? `− ${money(-v)}` : money(v)}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-3 border-t border-rose-100 pt-2">
          <dt className="font-bold text-ink-900">You get back</dt>
          <dd className="font-extrabold text-emerald-700">{money(p.refund)}</dd>
        </div>
      </dl>
      {p.estimate && <p className="text-xs text-ink-500">This is the airline&apos;s quote. The final refund follows what the airline settles, which is usually the same.</p>}
      {p.message && <p className="text-xs text-ink-500">{forCustomer(p.message)}</p>}
      <p className="text-xs text-ink-500">Refunds go back the way you paid, usually within 5 to 7 working days of the cancellation going through.</p>
      <Field label="Reason (optional)">
        <Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="Plans changed" />
      </Field>
      {result?.error && <Alert tone="error">{result.error}</Alert>}
      <div className="flex flex-wrap gap-2">
        <Button
          variant="danger"
          disabled={loading}
          onClick={() =>
            start(async () => {
              const r = await cancelMyBookingAction(bookingId, reason);
              if (!r.ok) return setResult({ error: r.error });
              setResult({ done: r.pending ? `We've asked the ${product === "FLIGHT" ? "airline" : "supplier"} to cancel. We'll email you when they confirm and your refund is on its way.` : "Your booking is cancelled and your refund is on its way. We've emailed you the details." });
              router.refresh();
            })
          }
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Ban className="h-4 w-4" />} Cancel and refund {money(p.refund)}
        </Button>
        <Button variant="ghost" onClick={onClose} disabled={loading}>Keep booking</Button>
      </div>
    </div>
  );
}

function ChangeForm({ bookingId, product, twoDates, onClose }: { bookingId: string; product: string; twoDates: boolean; onClose: () => void }) {
  const [state, action] = useActionState(requestDateChangeAction.bind(null, bookingId), undefined);
  const today = new Date().toISOString().slice(0, 10);
  if (state?.ok) {
    return (
      <Alert tone="success" title="Request sent">
        <span className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />We&apos;ll check the cost and contact you before changing anything.</span>
      </Alert>
    );
  }
  const hotel = product === "HOTEL";
  return (
    <form action={action} className="space-y-3 rounded-xl border border-ink-100 bg-ink-50/60 p-4">
      <p className="text-sm font-bold text-ink-900">Ask for new dates</p>
      <p className="text-xs text-ink-500">
        {hotel ? "We'll check the hotel's availability and price for the new dates." : "We'll get the airline's change fee and any fare difference."} Nothing changes until you agree the cost.
      </p>
      {state && !state.ok && <Alert tone="error">{state.error}</Alert>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={hotel ? "New check-in" : "New travel date"}>
          <Input type="date" name="date" min={today} required />
        </Field>
        {twoDates && (
          <Field label={hotel ? "New check-out" : "New return date"}>
            <Input type="date" name="returnDate" min={today} required={hotel} />
          </Field>
        )}
      </div>
      <Field label="Anything else? (optional)">
        <Textarea name="note" rows={2} maxLength={500} placeholder={hotel ? "e.g. same room type" : "e.g. evening flight if possible"} />
      </Field>
      <div className="flex gap-2">
        <SubmitButton pendingText="Sending…">Send request</SubmitButton>
        <Button type="button" variant="ghost" onClick={onClose}>Back</Button>
      </div>
    </form>
  );
}
