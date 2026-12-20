"use client";
import { useActionState } from "react";
import { Search } from "lucide-react";
import { Alert, Field, Input } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { findBookingAction } from "@/app/actions/booking";

/** Manage-booking lookup: booking reference + the email or mobile it was made with. */
export function FindBookingForm({ compact }: { compact?: boolean }) {
  const [state, action] = useActionState(findBookingAction, undefined);
  return (
    <form action={action} noValidate className={compact ? "grid gap-3 sm:grid-cols-[1fr_1.4fr_auto] sm:items-end" : "space-y-4"}>
      {state?.error && <Alert tone="error" className={compact ? "sm:col-span-3" : undefined}>{state.error}</Alert>}
      <Field label="Booking reference" error={state?.errors?.ref}>
        <Input name="ref" required aria-invalid={!!state?.errors?.ref} autoComplete="off" autoCapitalize="characters" spellCheck={false} defaultValue={state?.fields?.ref} placeholder="e.g. MTAB23CD45" className="font-mono uppercase placeholder:font-sans placeholder:normal-case" />
      </Field>
      <Field label="Email or mobile used to book" error={state?.errors?.contact}>
        <Input name="contact" required aria-invalid={!!state?.errors?.contact} autoComplete="email" defaultValue={state?.fields?.contact} placeholder="you@example.com or 98765 43210" />
      </Field>
      <SubmitButton className={compact ? "h-11" : "w-full"} size={compact ? undefined : "lg"} pendingText="Finding…">
        <Search className="h-4 w-4" /> Find booking
      </SubmitButton>
    </form>
  );
}
