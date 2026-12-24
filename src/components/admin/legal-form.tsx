"use client";
import { useActionState, useEffect } from "react";
import { Alert, Checkbox, Field, Input } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { saveLegalAction, type FormState } from "@/lib/admin/actions/settings";
import { toast } from "./client";

import type { LegalInput } from "@/lib/legal/validate";

export type LegalValues = LegalInput;

const FIELDS: { name: keyof Omit<LegalValues, "approved">; label: string; hint?: string; placeholder?: string; type?: string; mono?: boolean; wide?: boolean }[] = [
  { name: "legalName", label: "Registered company name", hint: "As on your GST or company registration. Printed on invoices and policy pages.", placeholder: "e.g. Your Company Private Limited", wide: true },
  { name: "address", label: "Registered office address", hint: "Shown beside the Secunderabad office address. Leave empty if it is the same.", wide: true },
  { name: "gstin", label: "GSTIN", hint: "With a GSTIN, invoices print as GST tax invoices.", placeholder: "36ABCDE1234F1Z5", mono: true },
  { name: "pan", label: "PAN", placeholder: "ABCDE1234F", mono: true },
  { name: "cin", label: "CIN or LLPIN", hint: "Leave empty for a proprietorship or partnership.", placeholder: "U63040TG2020PTC123456", mono: true },
  { name: "grievanceName", label: "Grievance officer", hint: "Named in the footer and on the contact, privacy and terms pages. The E-Commerce Rules ask for a name, a designation and contact details.", placeholder: "Full name" },
  { name: "grievanceTitle", label: "Their designation", hint: "Shown as “Grievance officer” if left empty.", placeholder: "e.g. Customer Relations Manager" },
  { name: "grievanceEmail", label: "Grievance email", hint: "Leave empty to use the support email.", placeholder: "grievance@maxtravel.in", type: "email" },
  { name: "grievancePhone", label: "Grievance phone", hint: "Leave empty to use the support phone.", type: "tel" },
  { name: "grievanceHours", label: "Grievance response hours", hint: "Leave empty to use the office hours.", placeholder: "e.g. 10 AM – 6 PM, Monday to Saturday" },
  { name: "travellerIdDays", label: "Delete passport details and birth dates after", hint: "Days after the trip ends (or after an unpaid booking was last used). 30 or more. Empty keeps them. Deleting can't be undone.", placeholder: "Days", type: "number" },
  { name: "enquiryDays", label: "Delete tour and visa enquiries after", hint: "Days since the enquiry was last updated. 30 or more. Empty keeps them. Deleting can't be undone.", placeholder: "Days", type: "number" },
];

export function LegalForm({ values, fromEnv }: { values: LegalValues; fromEnv: Partial<Record<keyof LegalValues, string>> }) {
  const [state, action] = useActionState<FormState, FormData>(saveLegalAction, null);
  useEffect(() => {
    if (state?.ok) toast(state.message ?? "Saved");
  }, [state]);
  return (
    <form action={action} className="space-y-4" noValidate>
      {state?.message && !state.ok && <Alert tone="error">{state.message}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        {FIELDS.map((f) => (
          <Field
            key={f.name}
            label={f.label}
            error={state?.errors?.[f.name]}
            hint={!values[f.name] && fromEnv[f.name] ? `Using ${fromEnv[f.name]} from extra.env until you save one here.` : f.hint}
            className={f.wide ? "sm:col-span-2" : undefined}
          >
            <Input name={f.name} type={f.type ?? "text"} defaultValue={state?.typed?.[f.name] ?? values[f.name]} placeholder={f.placeholder} className={f.mono ? "font-mono uppercase" : undefined} autoComplete="off" />
          </Field>
        ))}
      </div>
      <Checkbox name="approved" key={state?.typed ? `typed-${state.typed.approved}` : "saved"} defaultChecked={state?.typed ? state.typed.approved === "on" : values.approved} label="I've reviewed the policy pages. Remove the “Draft for review” note from them." />
      <SubmitButton size="sm" pendingText="Saving…">
        Save company details
      </SubmitButton>
    </form>
  );
}
