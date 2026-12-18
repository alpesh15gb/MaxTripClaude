"use client";
import { useActionState, useEffect } from "react";
import { Alert, Checkbox, Field, Input } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { saveLegalAction, type FormState } from "@/lib/admin/actions/settings";
import { toast } from "./client";

export type LegalValues = { legalName: string; gstin: string; pan: string; cin: string; grievanceName: string; grievanceEmail: string; approved: boolean };

const FIELDS: { name: keyof Omit<LegalValues, "approved">; label: string; hint?: string; placeholder?: string; type?: string; mono?: boolean }[] = [
  { name: "legalName", label: "Registered company name", hint: "As on your GST or company registration. Printed on invoices and policy pages.", placeholder: "e.g. Your Company Private Limited" },
  { name: "gstin", label: "GSTIN", hint: "With a GSTIN, invoices print as GST tax invoices.", placeholder: "36ABCDE1234F1Z5", mono: true },
  { name: "pan", label: "PAN", placeholder: "ABCDE1234F", mono: true },
  { name: "cin", label: "CIN or LLPIN", hint: "Leave empty for a proprietorship or partnership.", placeholder: "U63040TG2020PTC123456", mono: true },
  { name: "grievanceName", label: "Grievance officer", hint: "Named on the privacy and terms pages, as consumer and data protection rules ask.", placeholder: "Full name" },
  { name: "grievanceEmail", label: "Grievance email", hint: "Leave empty to use the support email.", placeholder: "grievance@maxtravel.in", type: "email" },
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
            className={f.name === "legalName" ? "sm:col-span-2" : undefined}
          >
            <Input name={f.name} type={f.type ?? "text"} defaultValue={values[f.name]} placeholder={f.placeholder} className={f.mono ? "font-mono uppercase" : undefined} autoComplete="off" />
          </Field>
        ))}
      </div>
      <Checkbox name="approved" defaultChecked={values.approved} label="I've reviewed the policy pages. Remove the “Draft for review” note from them." />
      <SubmitButton size="sm" pendingText="Saving…">
        Save company details
      </SubmitButton>
    </form>
  );
}
