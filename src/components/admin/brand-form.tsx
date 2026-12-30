"use client";
import { startTransition, useActionState, useEffect, useState } from "react";
import { Alert, Field, Input } from "@/components/ui";
import { saveBrandAction, type FormState } from "@/lib/admin/actions/settings";
import { toast } from "./client";
import { SaveBar } from "./sections";
import { Panel } from "./ui";

export function BrandForm({ phone, email }: { phone: string; email: string }) {
  const [state, action, saving] = useActionState<FormState, FormData>(saveBrandAction, null);
  const [v, setV] = useState({ phone, email });
  const [seen, setSeen] = useState({ phone, email });
  if (seen.phone !== phone || seen.email !== email) {
    setSeen({ phone, email });
    setV({ phone, email });
  }
  useEffect(() => {
    if (state?.ok) toast(state.message ?? "Saved");
  }, [state]);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }}
      className="space-y-5"
      noValidate
    >
      {state?.message && !state.ok && <Alert tone="error">{state.message}</Alert>}
      <Panel title="Support contact" sub="Shown to customers on the site, in emails, on invoices and in abandoned-cart messages.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Support phone" error={state?.errors?.supportPhone}>
            <Input name="supportPhone" type="tel" value={v.phone} onChange={(e) => setV((x) => ({ ...x, phone: e.target.value }))} aria-label="Support phone" />
          </Field>
          <Field label="Support email" error={state?.errors?.supportEmail}>
            <Input name="supportEmail" type="email" value={v.email} onChange={(e) => setV((x) => ({ ...x, email: e.target.value }))} aria-label="Support email" />
          </Field>
        </div>
      </Panel>
      <SaveBar dirty={v.phone !== phone || v.email !== email} saving={saving} label="Save contact details" onDiscard={() => setV({ phone, email })} />
    </form>
  );
}
