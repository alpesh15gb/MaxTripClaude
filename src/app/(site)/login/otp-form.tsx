"use client";
import { useActionState } from "react";
import { Smartphone } from "lucide-react";
import { Alert, Field, Input } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { otpAction } from "./otp-actions";

export function OtpLoginForm({ next }: { next?: string }) {
  const [state, action] = useActionState(otpAction, undefined);
  const step = state?.step ?? "phone";
  return (
    <details className="group mt-6 rounded-2xl border border-ink-100 bg-white p-4" open={!!state}>
      <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-semibold text-ink-900">
        <Smartphone className="h-4 w-4 text-brand-600" aria-hidden /> Log in with a code on your mobile
      </summary>
      <form action={action} className="mt-4 space-y-4">
        {next && <input type="hidden" name="next" value={next} />}
        {state?.error && <Alert tone="error">{state.error}</Alert>}
        {state?.notice && !state.error && <Alert tone="success">{state.notice}</Alert>}
        {step === "phone" ? (
          <>
            <Field label="Mobile number">
              <Input name="mobile" type="tel" inputMode="numeric" autoComplete="tel-national" required defaultValue={state?.mobile} placeholder="98765 43210" />
            </Field>
            <input type="hidden" name="intent" value="send" />
            <SubmitButton className="w-full" pendingText="Sending…">Send code</SubmitButton>
          </>
        ) : (
          <>
            <input type="hidden" name="mobile" value={state?.mobile ?? ""} />
            <Field label="6-digit code">
              <Input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} placeholder="123456" required autoFocus />
            </Field>
            <SubmitButton className="w-full" name="intent" value="verify" pendingText="Checking…">Log in</SubmitButton>
            <div className="flex justify-between text-sm">
              <button name="intent" value="change" formNoValidate className="font-semibold text-ink-500 hover:underline">Change number</button>
              <button name="intent" value="resend" formNoValidate className="font-semibold text-brand-700 hover:underline">Send a new code</button>
            </div>
          </>
        )}
      </form>
    </details>
  );
}
