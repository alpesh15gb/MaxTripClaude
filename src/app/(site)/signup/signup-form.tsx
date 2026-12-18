"use client";
import Link from "next/link";
import { useActionState } from "react";
import { Alert, Field, Input } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { signupAction } from "../login/actions";

export function SignupForm({ next }: { next?: string }) {
  const [state, action] = useActionState(signupAction, undefined);
  const f = state?.fields;
  return (
    <form action={action} className="space-y-4">
      {next && <input type="hidden" name="next" value={next} />}
      {state?.error && <Alert tone="error">{state.error}</Alert>}
      <Field label="Full name">
        <Input name="name" autoComplete="name" required defaultValue={f?.name} placeholder="As on your ID" />
      </Field>
      <Field label="Email">
        <Input name="email" type="email" autoComplete="email" required defaultValue={f?.email} placeholder="you@example.com" />
      </Field>
      <Field label="Mobile number" hint="We'll send booking updates here.">
        <div className="flex">
          <span className="inline-flex h-11 items-center rounded-l-xl border border-r-0 border-ink-200 bg-ink-50 px-3 text-sm font-semibold text-ink-600">+91</span>
          <Input name="mobile" type="tel" inputMode="numeric" autoComplete="tel-national" pattern="[6-9][0-9]{9}" maxLength={10} required defaultValue={f?.mobile} placeholder="98765 43210" className="rounded-l-none" />
        </div>
      </Field>
      <Field label="Password" hint="At least 8 characters.">
        <Input name="password" type="password" autoComplete="new-password" minLength={8} required placeholder="Create a password" />
      </Field>
      <SubmitButton className="w-full" size="lg" pendingText="Creating account…">
        Create account
      </SubmitButton>
      <p className="text-center text-xs text-ink-500">By creating an account you agree to MaxTravel&apos;s{" "}
        <Link href="/terms" className="font-semibold text-ink-700 underline">terms of use</Link> and{" "}
        <Link href="/privacy" className="font-semibold text-ink-700 underline">privacy policy</Link>.</p>
      <p className="text-center text-sm text-ink-500">
        Already have an account?{" "}
        <Link href={next ? `/login?next=${encodeURIComponent(next)}` : "/login"} className="font-bold text-brand-700 hover:underline">
          Log in
        </Link>
      </p>
    </form>
  );
}
