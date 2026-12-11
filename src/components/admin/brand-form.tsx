"use client";
import { useActionState, useEffect } from "react";
import { Alert, Field, Input } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { saveBrandAction, type FormState } from "@/lib/admin/actions/settings";
import { toast } from "./client";

export function BrandForm({ phone, email }: { phone: string; email: string }) {
  const [state, action] = useActionState<FormState, FormData>(saveBrandAction, null);
  useEffect(() => {
    if (state?.ok) toast(state.message ?? "Saved");
  }, [state]);
  return (
    <form action={action} className="space-y-4" noValidate>
      {state?.message && !state.ok && <Alert tone="error">{state.message}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Support phone" error={state?.errors?.supportPhone}>
          <Input name="supportPhone" type="tel" defaultValue={phone} />
        </Field>
        <Field label="Support email" error={state?.errors?.supportEmail}>
          <Input name="supportEmail" type="email" defaultValue={email} />
        </Field>
      </div>
      <SubmitButton size="sm" pendingText="Saving…">
        Save contact details
      </SubmitButton>
    </form>
  );
}
