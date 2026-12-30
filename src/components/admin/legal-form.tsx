"use client";
import { startTransition, useActionState, useEffect, useState } from "react";
import { Alert, Checkbox, Field, Input } from "@/components/ui";
import { saveLegalAction, type FormState } from "@/lib/admin/actions/settings";
import type { LegalInput } from "@/lib/legal/validate";
import { toast } from "./client";
import { SaveBar } from "./sections";
import { Panel } from "./ui";

export type LegalValues = LegalInput;

type FieldDef = { name: keyof Omit<LegalValues, "approved">; label: string; hint?: string; placeholder?: string; type?: string; mono?: boolean; wide?: boolean };

const GROUPS: { title: string; sub: string; fields: FieldDef[] }[] = [
  { title: "Company", sub: "Printed on invoices, in the site footer and on the policy pages.", fields: [
    { name: "legalName", label: "Registered company name", hint: "As on your GST or company registration. Printed on invoices and policy pages.", placeholder: "e.g. Your Company Private Limited", wide: true },
    { name: "address", label: "Registered office address", hint: "Shown beside the Secunderabad office address. Leave empty if it is the same.", wide: true },
    { name: "gstin", label: "GSTIN", hint: "With a GSTIN, invoices print as GST tax invoices.", placeholder: "36ABCDE1234F1Z5", mono: true },
    { name: "pan", label: "PAN", placeholder: "ABCDE1234F", mono: true },
    { name: "cin", label: "CIN or LLPIN", hint: "Leave empty for a proprietorship or partnership.", placeholder: "U63040TG2020PTC123456", mono: true },
  ] },
  { title: "Grievance officer", sub: "The E-Commerce Rules ask for a name, a designation and contact details.", fields: [
    { name: "grievanceName", label: "Name", hint: "Shown in the footer and on the contact, privacy and terms pages.", placeholder: "Full name" },
    { name: "grievanceTitle", label: "Designation", hint: "Shown as “Grievance officer” if left empty.", placeholder: "e.g. Customer Relations Manager" },
    { name: "grievanceEmail", label: "Email", hint: "Leave empty to use the support email.", placeholder: "grievance@maxtravel.in", type: "email" },
    { name: "grievancePhone", label: "Phone", hint: "Leave empty to use the support phone.", type: "tel" },
    { name: "grievanceHours", label: "Response hours", hint: "Leave empty to use the office hours.", placeholder: "e.g. 10 AM – 6 PM, Monday to Saturday" },
  ] },
  { title: "Deleting old personal data", sub: "How long the site keeps travellers' details. Leave empty to keep them.", fields: [
    { name: "travellerIdDays", label: "Delete passport details and birth dates after", hint: "Days after the trip ends (or after an unpaid booking was last used). 30 or more. Empty keeps them. Deleting can't be undone.", placeholder: "Days", type: "number" },
    { name: "enquiryDays", label: "Delete enquiries and website chats after", hint: "Days since the enquiry was last updated or the chat last used. 30 or more. Empty keeps them. Deleting can't be undone.", placeholder: "Days", type: "number" },
  ] },
];

type Props = { values: LegalValues; fromEnv: Partial<Record<keyof LegalValues, string>> };

export function LegalForm(p: Props) {
  const [state, action, saving] = useActionState<FormState, FormData>(saveLegalAction, null);
  const [undone, setUndone] = useState(0);
  useEffect(() => {
    if (state?.ok) toast(state.message ?? "Saved");
  }, [state]);
  // The fields start again from what is stored once that changes, or on Undo.
  return <LegalFields key={`${undone}|${JSON.stringify(p.values)}`} {...p} state={state} action={action} saving={saving} onDiscard={() => setUndone((n) => n + 1)} />;
}

function LegalFields({ values, fromEnv, state, action, saving, onDiscard }: Props & { state: FormState; action: (fd: FormData) => void; saving: boolean; onDiscard: () => void }) {
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (state?.ok) setDirty(false);
  }, [state]);
  return (
    <form
      // Not `action`: React would empty the fields again after a save that was refused.
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }}
      onChange={() => setDirty(true)}
      className="space-y-5"
      noValidate
    >
      {state?.message && !state.ok && <Alert tone="error">{state.message}</Alert>}
      {GROUPS.map((g) => (
        <Panel key={g.title} title={g.title} sub={g.sub}>
          <div className="grid gap-4 sm:grid-cols-2">
            {g.fields.map((f) => (
              <Field
                key={f.name}
                label={f.label}
                error={state?.errors?.[f.name]}
                hint={!values[f.name] && fromEnv[f.name] ? `Using ${fromEnv[f.name]} from the server (extra.env) until you save one here.` : f.hint}
                className={f.wide ? "sm:col-span-2" : undefined}
              >
                <Input name={f.name} type={f.type ?? "text"} defaultValue={values[f.name]} placeholder={f.placeholder} className={f.mono ? "font-mono uppercase placeholder:normal-case" : undefined} autoComplete="off" aria-label={`${g.title}: ${f.label}`} />
              </Field>
            ))}
          </div>
        </Panel>
      ))}
      <Panel title="Policy pages" sub="Terms, privacy, refunds, delivery and fees.">
        <Checkbox name="approved" defaultChecked={values.approved} label="I've reviewed the policy pages. Remove the “Draft for review” note from them." />
      </Panel>
      <SaveBar dirty={dirty} saving={saving} label="Save company details" onDiscard={onDiscard} />
    </form>
  );
}
