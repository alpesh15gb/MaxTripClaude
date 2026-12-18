"use client";
import { useActionState, useEffect } from "react";
import { Alert } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { sendTestEmailAction, type FormState } from "@/lib/admin/actions/settings";
import { toast } from "./client";

export function TestEmailButton({ disabled }: { disabled?: boolean }) {
  const [state, action] = useActionState<FormState, FormData>(sendTestEmailAction, null);
  useEffect(() => {
    if (state?.ok) toast(state.message ?? "Sent");
  }, [state]);
  return (
    <form action={action} className="space-y-2">
      {state?.message && !state.ok && <Alert tone="error">{state.message}</Alert>}
      <SubmitButton size="sm" variant="secondary" pendingText="Sending…" disabled={disabled}>
        Send a test email to me
      </SubmitButton>
    </form>
  );
}
