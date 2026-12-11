"use client";
import { useEffect, useRef, useState } from "react";
import { CreditCard, Landmark, Lock, Smartphone, Check, AlertCircle } from "lucide-react";
import { sandboxPayAction } from "./actions";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/format";

type Method = "CARD" | "UPI" | "NETBANKING";
const TABS: { id: Method; label: string; icon: typeof CreditCard }[] = [
  { id: "CARD", label: "Card", icon: CreditCard },
  { id: "UPI", label: "UPI", icon: Smartphone },
  { id: "NETBANKING", label: "Net banking", icon: Landmark },
];
const BANKS = ["Sandbox Bank of India", "Test Federal Bank", "Demo Co-operative Bank", "Example National Bank"];

export function SandboxCheckout({ txn, amountLabel }: { txn: string; amountLabel: string }) {
  const [method, setMethod] = useState<Method>("CARD");
  const [bank, setBank] = useState(BANKS[0]);
  const [phase, setPhase] = useState<"idle" | "processing" | "redirect">("idle");
  const [outcome, setOutcome] = useState<"success" | "failure">("success");
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (token) formRef.current?.submit();
  }, [token]);

  async function run(o: "success" | "failure") {
    setOutcome(o);
    setError(null);
    setPhase("processing");
    const [res] = await Promise.all([sandboxPayAction(txn, o, method).catch(() => ({ error: "Network error. Please try again." }) as { token?: string; error?: string }), new Promise((r) => setTimeout(r, 1500))]);
    if (res.error || !res.token) {
      setError(res.error ?? "Something went wrong.");
      setPhase("idle");
      return;
    }
    setPhase("redirect");
    setToken(res.token);
  }

  const busy = phase !== "idle";

  return (
    <div className="relative">
      <div role="tablist" aria-label="Payment method" className="grid grid-cols-3 gap-2 rounded-2xl bg-ink-100 p-1">
        {TABS.map(({ id, label, icon: I }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={method === id}
            disabled={busy}
            onClick={() => setMethod(id)}
            className={cn("flex h-11 items-center justify-center gap-2 rounded-xl text-sm font-semibold transition", method === id ? "bg-white text-ink-900 shadow-sm" : "text-ink-500 hover:text-ink-800")}
          >
            <I className="h-4 w-4" /> {label}
          </button>
        ))}
      </div>

      <div className="mt-5 min-h-52">
        {method === "CARD" && (
          <div className="space-y-3">
            <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-ink-800 via-brand-900 to-brand-700 p-5 text-white shadow-lift">
              <div className="absolute -right-10 -top-10 h-32 w-32 rounded-full bg-white/10" />
              <div className="flex items-center justify-between">
                <span className="h-8 w-11 rounded-md bg-gradient-to-br from-amber-200 to-amber-400" />
                <span className="text-xs font-bold tracking-widest text-white/70">TEST CARD</span>
              </div>
              <p className="mt-6 font-mono text-lg tracking-[0.2em] tabular">4111 1111 1111 1111</p>
              <div className="mt-3 flex justify-between text-xs text-white/70">
                <span>SANDBOX USER</span>
                <span>12/30</span>
              </div>
            </div>
            <div className="grid grid-cols-[1fr_96px_96px] gap-2">
              <DemoInput label="Card number" value="4111 1111 1111 1111" />
              <DemoInput label="Expiry" value="12/30" />
              <DemoInput label="CVV" value="•••" />
            </div>
            <p className="text-xs text-ink-500">Test values are pre-filled and can't be edited. Never enter a real card here.</p>
          </div>
        )}
        {method === "UPI" && (
          <div className="space-y-3">
            <DemoInput label="UPI ID" value="success@sandbox" />
            <div className="flex items-center gap-3 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">
              <Check className="h-4 w-4" /> Verified test VPA · Sandbox User
            </div>
            <p className="text-xs text-ink-500">In live mode you&apos;d approve the request in your UPI app.</p>
          </div>
        )}
        {method === "NETBANKING" && (
          <ul className="grid gap-2 sm:grid-cols-2">
            {BANKS.map((b) => (
              <li key={b}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setBank(b)}
                  aria-pressed={bank === b}
                  className={cn("flex h-12 w-full items-center gap-3 rounded-xl border px-3 text-left text-sm font-medium transition", bank === b ? "border-brand-500 bg-brand-50 text-brand-800" : "border-ink-200 text-ink-700 hover:border-ink-300")}
                >
                  <Landmark className="h-4 w-4 shrink-0" /> {b}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {error && (
        <p role="alert" className="mb-3 flex items-center gap-2 rounded-xl bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">
          <AlertCircle className="h-4 w-4" /> {error}
        </p>
      )}

      <button
        type="button"
        onClick={() => run("success")}
        disabled={busy}
        className="flex h-13 w-full items-center justify-center gap-2 rounded-xl bg-brand-600 text-base font-bold text-white shadow-glow transition hover:bg-brand-700 active:scale-[0.99] disabled:opacity-70"
      >
        <Lock className="h-4 w-4" /> Pay {amountLabel}
      </button>
      <button type="button" onClick={() => run("failure")} disabled={busy} className="mt-2 h-11 w-full rounded-xl text-sm font-semibold text-ink-500 transition hover:bg-ink-100 hover:text-ink-800 disabled:opacity-60">
        Simulate failure
      </button>

      {busy && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center rounded-2xl bg-white/95 text-center backdrop-blur-sm" role="status" aria-live="polite">
          <Spinner className="h-10 w-10 text-brand-600" />
          <p className="mt-4 text-lg font-bold text-ink-900">{phase === "redirect" ? "Returning to MaxTravel…" : outcome === "success" ? "Processing payment…" : "Contacting your bank…"}</p>
          <p className="mt-1 text-sm text-ink-500">Please don&apos;t close or refresh this page.</p>
        </div>
      )}

      <form ref={formRef} method="POST" action="/api/payments/callback" className="hidden">
        <input type="hidden" name="x-gl-token" value={token ?? ""} />
        <input type="hidden" name="sandbox" value="1" />
      </form>
    </div>
  );
}

function DemoInput({ label, value }: { label: string; value: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-ink-500">{label}</span>
      <input readOnly value={value} tabIndex={-1} className="h-11 w-full cursor-not-allowed rounded-xl border border-ink-200 bg-ink-50 px-3 font-mono text-sm text-ink-700" />
    </label>
  );
}
