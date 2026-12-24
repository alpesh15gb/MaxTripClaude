"use client";
import { useActionState, useState } from "react";
import { Eye, EyeOff, KeyRound, Lock, Mail, Smartphone } from "lucide-react";
import { useAdminHref } from "@/components/admin/admin-path";
import { Alert, Field, inputClass } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { adminCodeAction, adminLoginAction, type LoginState } from "@/lib/admin/actions/auth";
import { cn } from "@/lib/format";

export function LoginForm({ next }: { next: string }) {
  const [state, action] = useActionState<LoginState, FormData>(adminLoginAction, null);
  const [show, setShow] = useState(false);
  if (state?.step) return <CodeForm first={state} next={next} />;
  return (
    <form action={action} className="mt-8 space-y-4" noValidate>
      <input type="hidden" name="next" value={next} />
      {state?.error && <Alert tone="error">{state.error}</Alert>}
      <Field label={<span>Work email</span>}>
        <div className="relative">
          <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
          <input
            name="email"
            type="email"
            autoComplete="username"
            required
            defaultValue={state?.email}
            placeholder="you@maxtravel.in"
            aria-label="Work email"
            className={cn(inputClass, "pl-10", state?.error && "border-rose-300")}
          />
        </div>
      </Field>
      <Field label="Password">
        <div className="relative">
          <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
          <input
            name="password"
            type={show ? "text" : "password"}
            autoComplete="current-password"
            required
            placeholder="••••••••"
            aria-label="Password"
            className={cn(inputClass, "pl-10 pr-11", state?.error && "border-rose-300")}
          />
          <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-1.5 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-lg text-ink-400 hover:text-ink-700" aria-label={show ? "Hide password" : "Show password"}>
            {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
      </Field>
      <SubmitButton className="w-full" size="lg" pendingText="Signing in…">
        Sign in
      </SubmitButton>
    </form>
  );
}

function CodeForm({ first, next }: { first: Exclude<LoginState, null>; next: string }) {
  const [state, action] = useActionState<LoginState, FormData>(adminCodeAction, first);
  const adminHref = useAdminHref();
  const s = state ?? first;
  const setup = s.step === "setup" ? s : first.step === "setup" ? first : null;
  if (!s.step && s.error) {
    return (
      <div className="mt-8 space-y-4">
        <Alert tone="error">{s.error}</Alert>
        <a href={adminHref("/admin/login")} className="text-sm font-semibold text-brand-600 hover:underline">Sign in again</a>
      </div>
    );
  }
  return (
    <form action={action} className="mt-8 space-y-4" noValidate>
      <input type="hidden" name="next" value={next} />
      {setup ? (
        <div className="space-y-3 rounded-2xl border border-brand-100 bg-brand-50/60 p-4 text-sm text-ink-700">
          <p className="flex items-center gap-2 font-semibold text-ink-900">
            <Smartphone className="h-4 w-4 text-brand-600" /> Set up two-step sign-in
          </p>
          <p>Admin accounts need a code from an authenticator app (Google Authenticator, Microsoft Authenticator or Authy) as well as the password.</p>
          <ol className="list-decimal space-y-1 pl-5">
            <li>In the app, add an account and choose to enter a setup key.</li>
            <li>
              Account: <b>{setup.account}</b>, key:
              <code className="mt-1 block select-all break-all rounded-lg bg-white px-2.5 py-2 font-mono text-[13px] tracking-wider text-ink-900 ring-1 ring-ink-200">{setup.secret.replace(/(.{4})/g, "$1 ").trim()}</code>
            </li>
            <li>Type the 6-digit code the app shows below, and the setup code we sent to {setup.sentTo}.</li>
          </ol>
          <a href={setup.uri} className="inline-block text-xs font-semibold text-brand-600 hover:underline">On this phone? Open the authenticator app directly</a>
        </div>
      ) : (
        <p className="text-sm text-ink-600">Enter the 6-digit code from your authenticator app.</p>
      )}
      {s.error && <Alert tone="error">{s.error}</Alert>}
      <Field label="Code">
        <div className="relative">
          <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
          <input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]*" maxLength={7} required autoFocus placeholder="123 456" aria-label="Six-digit code" className={cn(inputClass, "pl-10 tabular tracking-[0.3em]")} />
        </div>
      </Field>
      {setup && (
        <Field label="Setup code" hint={`From ${setup.sentTo}. It shows that this is really you.`}>
          <input name="setupCode" autoComplete="off" maxLength={12} required placeholder="ABCD-EFGH" aria-label="Setup code" className={cn(inputClass, "uppercase tracking-[0.2em]")} />
        </Field>
      )}
      <SubmitButton className="w-full" size="lg" pendingText="Checking…">
        {setup ? "Turn on and sign in" : "Sign in"}
      </SubmitButton>
      <p className="text-xs text-ink-500">Lost your phone? Ask whoever runs the server to set ADMIN_2FA=off for a moment, sign in, then set it up again.</p>
    </form>
  );
}
