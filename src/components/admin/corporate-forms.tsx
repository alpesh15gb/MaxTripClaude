"use client";
import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Alert, Field, Input, Textarea } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { cn } from "@/lib/format";
import { addWalletFundsAction, saveBillingAction, type FormState } from "@/lib/admin/actions/corporates";
import { toast } from "./client";

function useToastOnOk(state: FormState, reset?: () => void) {
  const router = useRouter();
  useEffect(() => {
    if (state?.ok) {
      toast(state.message ?? "Saved");
      reset?.();
      router.refresh();
    }
  }, [state]);
}

const MODES = [
  { v: "WALLET", t: "Prepaid wallet", d: "Bookings debit a balance you top up." },
  { v: "CREDIT", t: "Credit line", d: "Book now, invoice later, up to a limit." },
  { v: "CARD", t: "Card at checkout", d: "Each booking is paid by card / UPI." },
];

export function BillingForm({ id, billingMode, creditLimit, creditUsed }: { id: string; billingMode: string; creditLimit: number; creditUsed: number }) {
  const [state, action] = useActionState<FormState, FormData>(saveBillingAction, null);
  const [mode, setMode] = useState(billingMode);
  useToastOnOk(state);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="id" value={id} />
      {state?.message && !state.ok && <Alert tone="error">{state.message}</Alert>}
      <div className="grid gap-2" role="radiogroup" aria-label="Billing mode">
        {MODES.map((m) => (
          <label key={m.v} className={cn("flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-brand-500/20", mode === m.v ? "border-brand-300 bg-brand-50/60" : "border-ink-200 hover:bg-ink-50")}>
            <input type="radio" name="billingMode" value={m.v} checked={mode === m.v} onChange={() => setMode(m.v)} className="mt-1 accent-brand-600" />
            <span>
              <span className="block text-sm font-semibold text-ink-900">{m.t}</span>
              <span className="block text-xs text-ink-500">{m.d}</span>
            </span>
          </label>
        ))}
      </div>
      <Field label="Credit limit ₹" error={state?.errors?.creditLimit} hint={mode === "CREDIT" ? `₹${Math.round(creditUsed).toLocaleString("en-IN")} currently used` : "Only used with a credit line"}>
        <Input name="creditLimit" inputMode="numeric" defaultValue={String(creditLimit)} className="tabular" />
      </Field>
      <SubmitButton size="sm" variant="secondary" pendingText="Saving…">
        Save billing
      </SubmitButton>
    </form>
  );
}

export function WalletTopUpForm({ id, balance }: { id: string; balance: number }) {
  const [state, action] = useActionState<FormState, FormData>(addWalletFundsAction, null);
  const ref = useRef<HTMLFormElement>(null);
  const [amt, setAmt] = useState("");
  useToastOnOk(state, () => {
    ref.current?.reset();
    setAmt("");
  });
  const n = Number(amt.replace(/[,₹\s]/g, "")) || 0;
  return (
    <form ref={ref} action={action} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      {state?.message && !state.ok && <Alert tone="error">{state.message}</Alert>}
      <Field label="Amount ₹" error={state?.errors?.amount}>
        <Input name="amount" inputMode="decimal" placeholder="50,000" value={amt} onChange={(e) => setAmt(e.target.value)} className="tabular" />
      </Field>
      <div className="flex flex-wrap gap-1.5">
        {[25000, 50000, 100000, 250000].map((v) => (
          <button key={v} type="button" onClick={() => setAmt(String(v))} className="h-8 rounded-full border border-ink-200 px-3 text-xs font-semibold text-ink-600 hover:border-brand-300 hover:text-brand-700">
            +₹{v.toLocaleString("en-IN")}
          </button>
        ))}
      </div>
      <Field label="Payment reference" error={state?.errors?.note}>
        <Textarea name="note" placeholder="e.g. NEFT UTR HDFC0000123456" className="min-h-16" />
      </Field>
      {n > 0 && (
        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
          New balance will be <span className="font-bold tabular">₹{Math.round(balance + n).toLocaleString("en-IN")}</span>
        </p>
      )}
      <SubmitButton size="sm" className="w-full" pendingText="Adding…">
        Add funds
      </SubmitButton>
    </form>
  );
}
