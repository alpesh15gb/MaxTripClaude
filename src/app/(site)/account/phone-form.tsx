"use client";
import { useActionState } from "react";
import { Alert, Field, Input } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { phoneAction } from "@/app/actions/account";

/** Confirms a mobile number with a code, so it can be used to log in. */
export function PhoneForm({ mobile }: { mobile?: string }) {
  const [state, action] = useActionState(phoneAction, undefined);
  if (state?.done) return <Alert tone="success">Your number is confirmed. You can now log in with a code sent to it.</Alert>;
  const code = state?.step === "code";
  return (
    <form action={action} className="space-y-3">
      {state?.error && <Alert tone="error">{state.error}</Alert>}
      {code ? (
        <>
          <input type="hidden" name="mobile" value={state?.mobile ?? ""} />
          <Field label={`6-digit code sent to ${state?.mobile}`}>
            <Input name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="123456" autoFocus />
          </Field>
          <div className="flex items-center gap-4">
            <SubmitButton size="sm" name="intent" value="verify" pendingText="Checking…">Confirm number</SubmitButton>
            <button name="intent" value="change" formNoValidate className="text-sm font-semibold text-ink-500 hover:underline">Change number</button>
          </div>
        </>
      ) : (
        <>
          <Field label="Mobile number">
            <Input name="mobile" type="tel" inputMode="numeric" autoComplete="tel-national" required defaultValue={state?.mobile ?? mobile} placeholder="98765 43210" />
          </Field>
          <SubmitButton size="sm" name="intent" value="send" pendingText="Sending…">Send code</SubmitButton>
        </>
      )}
    </form>
  );
}
