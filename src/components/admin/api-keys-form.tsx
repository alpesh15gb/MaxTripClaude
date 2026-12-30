"use client";
import { startTransition, useActionState, useEffect } from "react";
import { Alert, Badge, Button, Checkbox, Field, Input } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { saveApiKeysAction, testPhonepeAction, testRazorpayAction, testTripjackAction } from "@/lib/admin/actions/api-keys";
import type { FormState } from "@/lib/admin/actions/settings";
import { KEY_DEFS, type KeyGroup } from "@/lib/api-keys/defs";
import { toast } from "./client";

export type KeyView = { name: string; source: "saved" | "env" | "none"; display: string; unreadable: boolean };

const SOURCE: Record<KeyView["source"], { text: string; tone: "positive" | "neutral" | "attention" }> = {
  saved: { text: "Saved here", tone: "positive" },
  env: { text: "From extra.env", tone: "neutral" },
  none: { text: "Not set", tone: "attention" },
};

function TestButton({ action, label }: { action: (p: FormState, fd: FormData) => Promise<FormState>; label: string }) {
  const [state, run] = useActionState<FormState, FormData>(action, null);
  return (
    <form action={run} className="space-y-2">
      <SubmitButton size="sm" variant="secondary" pendingText="Testing…">
        {label}
      </SubmitButton>
      {state?.message && <Alert tone={state.ok ? "success" : "error"}>{state.message}</Alert>}
    </form>
  );
}

export function ApiKeysForm({ keys, canEdit, lockedReason, notice, inUse }: { keys: KeyView[]; canEdit: boolean; lockedReason?: string; /** What the keys in use now keep closed. */ notice?: string | null; /** What customers pay with now. */ inUse: string }) {
  const [state, action, saving] = useActionState<FormState, FormData>(saveApiKeysAction, null);
  useEffect(() => {
    if (state?.ok) toast(state.message ?? "Saved");
  }, [state]);
  const view = new Map(keys.map((k) => [k.name, k]));

  const group = (g: KeyGroup) => (
    <div className="grid gap-4 sm:grid-cols-2">
      {KEY_DEFS.filter((d) => d.group === g).map((d) => {
        const k = view.get(d.name)!;
        const src = SOURCE[k.source];
        const label = (
          <span className="flex flex-wrap items-center gap-2">
            {d.label}
            <Badge tone={src.tone}>{src.text}</Badge>
          </span>
        );
        const hint = k.unreadable ? "The saved value can't be read (the server's secret changed). Enter it again." : d.hint;
        return (
          <Field key={d.name} label={label} hint={hint} error={state?.errors?.[d.name]}>
            {d.kind === "select" ? (
              <select name={d.name} defaultValue={k.source === "saved" ? k.display : ""} disabled={!canEdit} className="h-11 w-full rounded-xl border border-ink-200 bg-white px-3 text-sm">
                <option value="">{k.source === "env" ? `Use extra.env (${k.display})` : "Use extra.env"}</option>
                {d.options!.map(([v, t]) => (
                  <option key={v} value={v}>{t}</option>
                ))}
              </select>
            ) : d.secret ? (
              <>
                <Input name={d.name} type="password" autoComplete="new-password" placeholder={k.display ? `${k.display}  (leave empty to keep)` : "Paste here"} disabled={!canEdit} className="font-mono" />
                {k.source === "saved" && <Checkbox name={`${d.name}__clear`} disabled={!canEdit} label="Remove the saved value and use extra.env" className="mt-2 text-xs" />}
              </>
            ) : (
              <Input name={d.name} defaultValue={k.source === "saved" ? k.display : ""} placeholder={k.source === "env" ? k.display : d.placeholder} disabled={!canEdit} autoComplete="off" className="font-mono" />
            )}
          </Field>
        );
      })}
    </div>
  );

  // The fields start again from what is stored once that changes, and only then.
  const stored = keys.map((k) => `${k.name}:${k.source}:${k.display}`).join("|");

  return (
    <div className="space-y-5">
      {!canEdit && lockedReason && <Alert tone="warning">{lockedReason}</Alert>}
      {notice && <Alert tone="warning">{notice}</Alert>}
      <form
        key={stored}
        // Not `action`: React resets such a form after every save, and a list then shows its first choice instead
        // of the saved one, so the next save would quietly switch the payment provider back.
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          startTransition(() => action(fd));
        }}
        className="space-y-6"
        noValidate
      >
        {state?.message && !state.ok && <Alert tone="error">{state.message}</Alert>}
        <section className="space-y-3">
          <p className="text-sm font-bold text-ink-800">Payments</p>
          <p className="text-sm text-ink-600">{inUse}</p>
          {group("payments")}
        </section>
        <section className="space-y-3">
          <p className="text-sm font-bold text-ink-800">PhonePe</p>
          {group("phonepe")}
        </section>
        <section className="space-y-3">
          <p className="text-sm font-bold text-ink-800">Razorpay</p>
          {group("razorpay")}
        </section>
        <section className="space-y-3">
          <p className="text-sm font-bold text-ink-800">TripJack</p>
          {group("tripjack")}
        </section>
        <Button type="submit" size="sm" disabled={!canEdit || saving} aria-busy={saving}>
          {saving ? "Saving…" : "Save API keys"}
        </Button>
      </form>
      {canEdit && (
        <div className="grid gap-4 border-t border-ink-100 pt-4 sm:grid-cols-3">
          <TestButton action={testPhonepeAction} label="Test PhonePe connection" />
          <TestButton action={testRazorpayAction} label="Test Razorpay connection" />
          <TestButton action={testTripjackAction} label="Test TripJack connection" />
        </div>
      )}
    </div>
  );
}
