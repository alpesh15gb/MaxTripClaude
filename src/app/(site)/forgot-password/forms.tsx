"use client";
import Link from "next/link";
import { useActionState } from "react";
import { MailCheck } from "lucide-react";
import { Alert, Field, Input } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { forgotPasswordAction, resetPasswordAction } from "./actions";

export function ForgotForm() {
  const [state, action] = useActionState(forgotPasswordAction, undefined);
  if (state?.sent) {
    return (
      <div className="space-y-4">
        <Alert tone="success" title="Check your inbox">
          If {state.email} has a MaxTravel account, we&apos;ve sent it a link to choose a new password. The link works for 30 minutes.
        </Alert>
        <p className="flex items-center gap-2 text-sm text-ink-500"><MailCheck className="h-4 w-4" aria-hidden /> Nothing after a few minutes? Check your spam folder.</p>
        <Link href="/login" className="inline-block text-sm font-bold text-brand-700 hover:underline">Back to log in</Link>
      </div>
    );
  }
  return (
    <form action={action} className="space-y-4">
      {state?.error && <Alert tone="error">{state.error}</Alert>}
      <Field label="Email">
        <Input name="email" type="email" autoComplete="email" required defaultValue={state?.email} placeholder="you@example.com" />
      </Field>
      <SubmitButton className="w-full" size="lg" pendingText="Sending…">Send reset link</SubmitButton>
      <p className="text-center text-sm text-ink-500">
        Remembered it? <Link href="/login" className="font-bold text-brand-700 hover:underline">Log in</Link>
      </p>
    </form>
  );
}

export function ResetForm({ token }: { token: string }) {
  const [state, action] = useActionState(resetPasswordAction, undefined);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="token" value={token} />
      {state?.error && <Alert tone="error">{state.error}</Alert>}
      <Field label="New password">
        <Input name="password" type="password" autoComplete="new-password" minLength={8} required placeholder="At least 8 characters" />
      </Field>
      <Field label="Type it again">
        <Input name="confirm" type="password" autoComplete="new-password" minLength={8} required placeholder="Same password" />
      </Field>
      <SubmitButton className="w-full" size="lg" pendingText="Saving…">Save new password</SubmitButton>
    </form>
  );
}
