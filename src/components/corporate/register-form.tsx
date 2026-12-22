"use client";
import Link from "next/link";
import { useActionState } from "react";
import { BadgeCheck, Building2, CircleCheck, Mail, UserRound, Wallet } from "lucide-react";
import { Alert, Field, Input, Select, Textarea } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { cn } from "@/lib/format";
import { corporateRegisterAction, type RegisterState } from "@/app/corporate/_actions/auth";

const STATES = [
  "Andaman and Nicobar Islands", "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chandigarh", "Chhattisgarh", "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jammu and Kashmir", "Jharkhand", "Karnataka", "Kerala", "Ladakh", "Lakshadweep", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Puducherry", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal",
];

const SPEND = [
  { v: "UNDER_1L", l: "Under ₹1 lakh" },
  { v: "1L_5L", l: "₹1 – 5 lakh" },
  { v: "5L_20L", l: "₹5 – 20 lakh" },
  { v: "OVER_20L", l: "Over ₹20 lakh" },
];

function Section({ icon, title, sub, children }: { icon: React.ReactNode; title: string; sub: string; children: React.ReactNode }) {
  return (
    <fieldset className="rounded-2xl border border-ink-100 bg-white p-5 shadow-soft sm:p-6">
      <legend className="sr-only">{title}</legend>
      <div className="mb-5 flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600">{icon}</span>
        <div>
          <p className="font-bold text-ink-900">{title}</p>
          <p className="text-sm text-ink-500">{sub}</p>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

export function CorporateRegisterForm({ byEmail }: { /** The password is chosen from an emailed link. */ byEmail: boolean }) {
  const [state, action] = useActionState<RegisterState, FormData>(corporateRegisterAction, undefined);
  if (state?.ok) {
    return (
      <div className="rounded-3xl border border-ink-100 bg-white p-6 text-center shadow-soft sm:p-10">
        <span className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-emerald-50 text-emerald-600">
          <CircleCheck className="h-8 w-8" />
        </span>
        <h2 className="mt-5 text-2xl font-extrabold tracking-tight text-ink-900">Thanks — {state.company} is registered</h2>
        <p className="mx-auto mt-2 max-w-md text-ink-500">Our business team now verifies your company details. Here&apos;s what happens next:</p>
        <ol className="mx-auto mt-8 max-w-md space-y-4 text-left">
          {[
            ...(state.confirm ? [{ t: "Open the link we've emailed you", b: `Check ${state.email} and choose your password. We can't approve the company before that.` }] : []),
            { t: "We verify your GSTIN and PAN", b: "Usually within one working day." },
            { t: "We email you at " + state.email, b: "Once approved, you can sign in straight away." },
            { t: "Set up your workspace", b: "Add employees, choose approvers and tune your travel policy. Then start booking." },
          ].map((s, i) => (
            <li key={i} className="flex gap-3.5">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand-600 text-sm font-bold text-white">{i + 1}</span>
              <span>
                <span className="block font-semibold text-ink-900">{s.t}</span>
                <span className="block text-sm text-ink-500">{s.b}</span>
              </span>
            </li>
          ))}
        </ol>
        <Link href="/corporate/login" className="mt-9 inline-flex h-12 items-center justify-center rounded-xl bg-brand-600 px-7 font-semibold text-white shadow-glow hover:bg-brand-700">
          Go to sign in
        </Link>
      </div>
    );
  }
  const fe = (state && !state.ok ? state.fieldErrors : undefined) ?? {};
  const val = (state && !state.ok ? state.values : undefined) ?? {};
  const err = (k: string) => fe[k] ?? null;
  const inv = (k: string) => (fe[k] ? "border-rose-400 focus:border-rose-500 focus:ring-rose-500/15" : "");
  return (
    <form action={action} className="space-y-5" noValidate key={JSON.stringify(val)}>
      {state && !state.ok && state.error && <Alert tone="error">{state.error}</Alert>}
      <Section icon={<Building2 className="h-5 w-5" />} title="Company details" sub="As they appear on your GST registration.">
        <Field label="Company name" error={err("companyName")}>
          <Input name="companyName" required placeholder="Acme Technologies" defaultValue={val.companyName} className={inv("companyName")} autoComplete="organization" />
        </Field>
        <Field label="Legal name" error={err("legalName")}>
          <Input name="legalName" required placeholder="Acme Technologies Private Limited" defaultValue={val.legalName} className={inv("legalName")} />
        </Field>
        <Field label="GSTIN" error={err("gstin")} hint="15 characters, e.g. 29ABCDE1234F1Z5">
          <Input name="gstin" required maxLength={15} placeholder="29ABCDE1234F1Z5" defaultValue={val.gstin} className={cn("uppercase tracking-wider", inv("gstin"))} />
        </Field>
        <Field label="PAN" error={err("pan")} hint="10 characters, e.g. ABCDE1234F">
          <Input name="pan" required maxLength={10} placeholder="ABCDE1234F" defaultValue={val.pan} className={cn("uppercase tracking-wider", inv("pan"))} />
        </Field>
        <Field label="Registered address" error={err("address")} className="sm:col-span-2">
          <Textarea name="address" required rows={2} placeholder="Floor, building, street, area" defaultValue={val.address} className={cn("min-h-20", inv("address"))} autoComplete="street-address" />
        </Field>
        <Field label="City" error={err("city")}>
          <Input name="city" required placeholder="Bengaluru" defaultValue={val.city} className={inv("city")} autoComplete="address-level2" />
        </Field>
        <Field label="State" error={err("state")}>
          <Select name="state" required defaultValue={val.state ?? ""} className={inv("state")}>
            <option value="" disabled>
              Choose state
            </option>
            {STATES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Select>
        </Field>
      </Section>

      <Section icon={<UserRound className="h-5 w-5" />} title="Your admin account" sub="You'll be the company's travel admin. You can add more admins later.">
        <Field label="Full name" error={err("adminName")}>
          <Input name="adminName" required placeholder="Sneha Kulkarni" defaultValue={val.adminName} className={inv("adminName")} autoComplete="name" />
        </Field>
        <Field label="Work email" error={err("email")}>
          <Input name="email" type="email" required placeholder="you@company.com" defaultValue={val.email} className={inv("email")} autoComplete="email" />
        </Field>
        <Field label="Mobile number" error={err("mobile")}>
          <div className="relative">
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-medium text-ink-500">+91</span>
            <Input name="mobile" type="tel" inputMode="numeric" required maxLength={14} placeholder="98450 12345" defaultValue={val.mobile} className={cn("pl-12", inv("mobile"))} autoComplete="tel-national" />
          </div>
        </Field>
        {byEmail ? (
          <p className="self-end pb-2 text-sm text-ink-500">We&apos;ll email you a link to choose your password.</p>
        ) : (
          <Field label="Password" error={err("password")} hint="At least 8 characters">
            <Input name="password" type="password" required minLength={8} placeholder="Create a password" className={inv("password")} autoComplete="new-password" />
          </Field>
        )}
      </Section>

      <Section icon={<Wallet className="h-5 w-5" />} title="Travel & billing" sub="Helps us set up the right account for you.">
        <Field label="Expected monthly travel spend" error={err("spend")}>
          <Select name="spend" required defaultValue={val.spend ?? ""} className={inv("spend")}>
            <option value="" disabled>
              Choose a range
            </option>
            {SPEND.map((s) => (
              <option key={s.v} value={s.v}>
                {s.l}
              </option>
            ))}
          </Select>
        </Field>
        <div className="sm:col-span-2">
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-500">Billing preference</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              { v: "WALLET", t: "Prepaid wallet", b: "Top up by bank transfer. Bookings are paid from the balance instantly." },
              { v: "CREDIT", t: "Request a credit line", b: "Book now, pay monthly. Subject to MaxTravel's credit review." },
            ].map((o) => (
              <label key={o.v} className="relative flex cursor-pointer gap-3 rounded-xl border border-ink-200 p-4 transition has-[:checked]:border-brand-500 has-[:checked]:bg-brand-50/60 has-[:checked]:ring-4 has-[:checked]:ring-brand-500/10">
                <input type="radio" name="billing" value={o.v} defaultChecked={(val.billing || "WALLET") === o.v} className="mt-0.5 h-4 w-4 accent-brand-600" />
                <span>
                  <span className="block text-sm font-bold text-ink-900">{o.t}</span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-ink-500">{o.b}</span>
                </span>
              </label>
            ))}
          </div>
          {err("billing") && <p className="mt-1.5 text-xs font-medium text-rose-600">{err("billing")}</p>}
        </div>
      </Section>

      <div className="rounded-2xl border border-ink-100 bg-white p-5 shadow-soft">
        <label className="flex cursor-pointer items-start gap-3 text-sm text-ink-700">
          <input type="checkbox" name="terms" className="mt-0.5 h-4 w-4 shrink-0 accent-brand-600" defaultChecked={val.terms === "on"} />
          <span>I confirm I&apos;m authorised to open a business account for this company and agree to MaxTravel&apos;s business terms.</span>
        </label>
        {err("terms") && <p className="mt-1.5 text-xs font-medium text-rose-600">{err("terms")}</p>}
        <SubmitButton size="lg" className="mt-5 h-12 w-full" pendingText="Creating your account…">
          Create business account
        </SubmitButton>
        <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-ink-500">
          <BadgeCheck className="h-3.5 w-3.5 text-emerald-600" /> Free to open · Verified within one working day
          <span className="mx-1 text-ink-300">·</span>
          <Mail className="h-3.5 w-3.5" /> We never share your details
        </p>
      </div>
    </form>
  );
}
