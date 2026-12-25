"use client";
import { useActionState, useState } from "react";
import { Eye, EyeOff, KeyRound, Lock, Mail, Smartphone } from "lucide-react";
import { useAdminHref } from "@/components/admin/admin-path";
import { CopyButton } from "@/components/booking/copy-button";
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
  if (setup) return <SetupForm s={setup} error={s.error} action={action} next={next} />;
  return (
    <form action={action} className="mt-8 space-y-4" noValidate>
      <input type="hidden" name="next" value={next} />
      <p className="text-sm text-ink-600">Enter the 6-digit code from your authenticator app. On a Mac or iPhone, that can be the Passwords app. This code is never emailed.</p>
      {s.error && <Alert tone="error">{s.error}</Alert>}
      <Field label="6-digit code">
        <AppCode autoFocus />
      </Field>
      <SubmitButton className="w-full" size="lg" pendingText="Checking…">
        Sign in
      </SubmitButton>
      <p className="text-xs text-ink-500">Lost your authenticator? Ask whoever runs the server to reset the phone code for your login, then set it up again.</p>
    </form>
  );
}

function AppCode({ autoFocus }: { autoFocus?: boolean }) {
  return (
    <div className="relative">
      <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
      <input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]*" maxLength={7} required autoFocus={autoFocus} placeholder="123 456" aria-label="Six-digit code" className={cn(inputClass, "pl-10 tabular tracking-[0.3em]")} />
    </div>
  );
}

type Setup = Extract<LoginState, { step: "setup" }>;

const MAIL_NOTE: Record<Setup["mail"], (to: string) => string> = {
  sent: (to) => `We emailed a code to ${to}. It can take a minute, so check spam too.`,
  earlier: (to) => `We've sent several emails to ${to} already, so we've paused them for up to an hour. The code in the newest one still works.`,
  limit: () => "Too many setup emails were sent in the last hour, so this one wasn't. Ask whoever runs the server to read you the code from its log, or try again in an hour.",
  failed: () => "The email couldn't be sent. Try sending it again, or ask whoever runs the server to read you the code from its log.",
  off: () => "Email isn't set up on this site. Ask whoever runs the server to read you the code from its log.",
};

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 rounded-2xl border border-ink-200 p-4 text-sm text-ink-700">
      <h3 className="flex items-center gap-2.5 font-semibold text-ink-900">
        <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-brand-600 text-xs font-bold text-white">{n}</span>
        {title}
      </h3>
      {children}
    </section>
  );
}

/** First sign-in: add the login to an authenticator, then prove it with its code and the emailed one. */
function SetupForm({ s, error, action, next }: { s: Setup; error?: string; action: (fd: FormData) => void; next: string }) {
  // Kept here so a mistyped 6-digit code doesn't also empty this box.
  const [mailCode, setMailCode] = useState("");
  const mailed = s.mail === "sent" || s.mail === "earlier";
  return (
    <>
      {/* A form of its own, so pressing Enter in a code box never asks for another email. */}
      <form id="resend-setup" action={action}>
        <input type="hidden" name="intent" value="resend" />
      </form>
      <form action={action} className="mt-8 space-y-4" noValidate>
        <input type="hidden" name="next" value={next} />
        <p className="text-sm text-ink-600">One-time setup. After this, you only need your password and a 6-digit code. Please finish within 30 minutes.</p>
        <Step n={1} title="Add this login to your authenticator">
          <a href={s.uri} className="flex h-11 items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 font-semibold text-white hover:bg-brand-700">
            <Smartphone className="h-4 w-4" /> Add to Passwords on this device
          </a>
          <p className="text-xs text-ink-500">For Mac and iPhone. If you&apos;re asked, choose the login for {s.account}.</p>
          <details>
            <summary className="cursor-pointer font-semibold text-brand-600">Use a phone app, or the button did nothing</summary>
            <div className="mt-3 space-y-3">
              <p>Scan this with Google Authenticator, Microsoft Authenticator or your phone&apos;s camera:</p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={s.qr} alt="QR code for your authenticator app" width={176} height={176} className="rounded-xl bg-white p-3 ring-1 ring-ink-200" />
              <p>Or copy this setup key. In Passwords on a Mac, open the login, then choose Edit, Set Up Code and paste it.</p>
              <div className="flex items-center gap-1 rounded-lg bg-white py-1 pl-2.5 pr-1 ring-1 ring-ink-200">
                <code className="min-w-0 flex-1 select-all break-all font-mono text-[13px] tracking-wider text-ink-900">{s.secret.replace(/(.{4})/g, "$1 ").trim()}</code>
                <CopyButton value={s.secret} label="setup key" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-ink-500 hover:bg-ink-100" />
              </div>
            </div>
          </details>
        </Step>
        <Step n={2} title="Enter the 6-digit code it shows">
          <AppCode />
        </Step>
        <Step n={3} title="Enter the code from your email">
          <p role="status">
            {s.resent && s.mail === "sent" ? "Sent again. " : ""}
            {MAIL_NOTE[s.mail](s.account)}
          </p>
          <input name="setupCode" value={mailCode} onChange={(e) => setMailCode(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={12} required placeholder="ABCD-EFGH" aria-label="Code from your email" className={cn(inputClass, "uppercase tracking-[0.2em]")} />
          {s.mail !== "off" && (
            <button type="submit" form="resend-setup" className="text-xs font-semibold text-brand-600 hover:underline">
              {mailed ? "Didn't get it? Send it again" : "Send it again"}
            </button>
          )}
        </Step>
        {error && <Alert tone="error">{error}</Alert>}
        <SubmitButton className="w-full" size="lg" pendingText="Checking…">
          Finish and sign in
        </SubmitButton>
      </form>
    </>
  );
}
