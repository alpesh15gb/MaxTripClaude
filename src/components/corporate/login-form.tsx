"use client";
import { useActionState, useState } from "react";
import { Eye, EyeOff, Lock, Mail } from "lucide-react";
import { Alert, Input, Label } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { corporateLoginAction, type LoginState } from "@/app/corporate/_actions/auth";

export function CorporateLoginForm() {
  const [state, action] = useActionState<LoginState, FormData>(corporateLoginAction, undefined);
  const [show, setShow] = useState(false);
  return (
    <form action={action} className="space-y-4" noValidate>
      {state?.error && (
        <Alert tone={state.error.startsWith("Your company is being verified") ? "warning" : "error"}>{state.error}</Alert>
      )}
      <div>
        <Label htmlFor="email">Work email</Label>
        <div className="relative">
          <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
          <Input id="email" name="email" type="email" autoComplete="username" required placeholder="you@company.com" defaultValue={state?.email} className="h-12 pl-10" />
        </div>
      </div>
      <div>
        <Label htmlFor="password">Password</Label>
        <div className="relative">
          <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
          <Input id="password" name="password" type={show ? "text" : "password"} autoComplete="current-password" required placeholder="Your password" className="h-12 pl-10 pr-12" />
          <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"} className="absolute right-1.5 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-lg text-ink-400 hover:text-ink-700">
            {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
      </div>
      <SubmitButton size="lg" className="h-12 w-full" pendingText="Signing in…">
        Sign in to MaxTravel Business
      </SubmitButton>
    </form>
  );
}
