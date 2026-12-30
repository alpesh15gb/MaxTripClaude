"use client";
// In place of payment, for a product the travel desk books by hand: who to call back, and nothing else.
import { useActionState, useEffect, useRef } from "react";
import { CheckCircle2, Headset } from "lucide-react";
import { sendEnquiry, type EnquiryState } from "@/app/actions/enquiry";
import { Alert, Field, Input, Textarea } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { ConsentBox, PrivacyLink, TermsLink } from "@/components/legal/consent-box";

export function RequestForm({ bookingId, contact, deskPhone, deskTel }: { bookingId: string; contact: { name: string; email: string; phone: string }; deskPhone: string; deskTel: string }) {
  const [state, action] = useActionState<EnquiryState, FormData>(sendEnquiry, undefined);
  const v = (k: string, d = "") => (state && !state.ok ? state.values?.[k] : undefined) ?? d;
  const err = (k: string) => (state && !state.ok ? state.errors[k] : undefined);
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (state) top.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [state]);

  const call = (
    <a href={deskTel} className="font-bold text-brand-700 hover:underline">
      {deskPhone}
    </a>
  );

  if (state?.ok)
    return (
      <div ref={top} role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center">
        <h2 className="flex items-center justify-center gap-2 text-lg font-extrabold text-ink-900">
          <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-600" aria-hidden /> We have your request
        </h2>
        <p className="mt-2 text-sm text-ink-700">
          Your reference is <span className="font-mono font-bold text-ink-900">{state.ref}</span>. Nothing is booked or charged yet. We&apos;ll call you to confirm the price and book it.
        </p>
        <p className="mt-3 text-sm text-ink-700">In a hurry? Call {call}, 9 AM to 9 PM every day.</p>
      </div>
    );

  return (
    <div ref={top} className="rounded-2xl border border-ink-100 bg-white p-5 shadow-soft sm:p-6">
      <h2 className="flex items-center gap-2 text-lg font-extrabold text-ink-900">
        <Headset className="h-5 w-5 text-brand-600" aria-hidden /> Our travel desk books this for you
      </h2>
      <p className="mt-1 text-sm text-ink-600">Send your number and we&apos;ll call you back to confirm the price and book it. You don&apos;t pay anything now.</p>
      <form action={action} className="mt-5 space-y-4" noValidate>
        <input type="hidden" name="kind" value="BOOKING" />
        <input type="hidden" name="bookingId" value={bookingId} />
        {/* Hidden from people; bots fill it */}
        <div className="absolute -left-[9999px] h-0 w-0 overflow-hidden" aria-hidden>
          <label>
            Website <input name="website" tabIndex={-1} autoComplete="off" />
          </label>
        </div>
        {state && !state.ok && state.message && <Alert tone="error">{state.message}</Alert>}
        <Field label="Full name" error={err("name")}>
          <Input name="name" defaultValue={v("name", contact.name)} autoComplete="name" required />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Mobile number" error={err("phone")}>
            <Input name="phone" type="tel" inputMode="numeric" defaultValue={v("phone", contact.phone)} autoComplete="tel-national" maxLength={14} required />
          </Field>
          <Field label="Email" error={err("email")}>
            <Input name="email" type="email" defaultValue={v("email", contact.email)} autoComplete="email" required />
          </Field>
        </div>
        <Field label="Anything we should know?" error={err("notes")}>
          <Textarea name="notes" defaultValue={v("notes")} maxLength={1000} rows={3} />
        </Field>
        <ConsentBox error={err("consent")} defaultChecked={v("consent") === "on"}>
          I agree to Max Travel using these details to contact me about this trip, as the <PrivacyLink /> explains, and to the <TermsLink />.
        </ConsentBox>
        <SubmitButton size="lg" className="w-full" pendingText="Sending…">
          Ask us to book this
        </SubmitButton>
        <p className="text-center text-xs text-ink-500">Prefer to talk now? Call {call}</p>
      </form>
    </div>
  );
}
