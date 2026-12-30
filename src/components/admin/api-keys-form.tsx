"use client";
import { startTransition, useActionState, useEffect, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Alert, Badge, Button, Checkbox, Field, Input, Select, Spinner } from "@/components/ui";
import type { Tone } from "@/components/ui/badge";
import { saveApiKeysAction, testPhonepeAction, testRazorpayAction, testTripjackAction } from "@/lib/admin/actions/api-keys";
import type { FormState } from "@/lib/admin/actions/settings";
import { KEY_DEFS, type KeyDef } from "@/lib/api-keys/defs";
import { cn } from "@/lib/format";
import { CopyButton, toast } from "./client";
import { SaveBar } from "./sections";

export type KeyView = { name: string; source: "saved" | "env" | "none"; display: string; unreadable: boolean };
export type CardStatus = { text: string; tone: Tone };

const DEF = new Map(KEY_DEFS.map((d) => [d.name, d]));
const inGroup = (g: KeyDef["group"]) => KEY_DEFS.filter((d) => d.group === g).map((d) => d.name);
const SERVERS = ["TRIPJACK_BASE_URL", "TRIPJACK_HOTEL_BASE_URL", "TRIPJACK_HOTEL_BOOKER_URL", "TRIPJACK_CABS_BASE_URL"];

/** Tests the keys that are saved, not the ones being typed, so it waits until those are saved. */
function TestButton({ action, label, dirty }: { action: (p: FormState, fd: FormData) => Promise<FormState>; label: string; dirty: boolean }) {
  const [state, run, busy] = useActionState<FormState, FormData>(action, null);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" size="sm" variant="secondary" disabled={busy || dirty} aria-busy={busy} onClick={() => startTransition(() => run(new FormData()))}>
          {busy && <Spinner className="h-4 w-4" />}
          {busy ? "Testing…" : label}
        </Button>
        {dirty && <span className="text-xs text-ink-500">Save your changes first. The test uses the saved keys.</span>}
      </div>
      {state?.message && !busy && <Alert tone={state.ok ? "success" : "error"}>{state.message}</Alert>}
    </div>
  );
}

function UrlRow({ label, url }: { label: string; url: string }) {
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-ink-50 p-3 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-ink-500">{label}</p>
        <p className="break-all font-mono text-sm text-ink-900">{url}</p>
      </div>
      <CopyButton text={url} label="Copy" toastText="Address copied" />
    </div>
  );
}

/** A card that folds. Folded fields stay in the form, so saving never drops them. */
function Card({ title, status, sub, open, onToggle, children }: { title: string; status: CardStatus; sub?: string; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-ink-100 bg-white shadow-soft">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full items-center gap-3 rounded-2xl px-5 py-4 text-left">
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-bold text-ink-900">{title}</span>
          {sub && <span className="mt-0.5 block text-xs text-ink-500">{sub}</span>}
        </span>
        <Badge tone={status.tone} dot className="shrink-0">
          {status.text}
        </Badge>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-ink-400 transition-transform", open && "rotate-180")} />
      </button>
      <div hidden={!open} className="space-y-5 border-t border-ink-100 p-5">
        {children}
      </div>
    </section>
  );
}

export interface ApiKeysProps {
  keys: KeyView[];
  canEdit: boolean;
  lockedReason?: string;
  /** What the keys in use now keep closed. */
  notice?: string | null;
  /** What customers pay with now. */
  inUse: string;
  status: { phonepe: CardStatus; razorpay: CardStatus; tripjack: CardStatus };
  /** Which TripJack services are on live servers. */
  services: { label: string; live: boolean }[];
  webhooks: { phonepe: string; razorpay: string; razorpayOld: string; https: boolean };
}

export function ApiKeysForm(p: ApiKeysProps) {
  const [state, action, saving] = useActionState<FormState, FormData>(saveApiKeysAction, null);
  const [undone, setUndone] = useState(0);
  useEffect(() => {
    if (state?.ok) toast(state.message ?? "Saved");
  }, [state]);
  // The fields start again from what is stored once that changes (or on Undo), and only then.
  const stored = p.keys.map((k) => `${k.name}:${k.source}:${k.display}`).join("|");
  return <KeyFields key={`${undone}|${stored}`} {...p} state={state} action={action} saving={saving} onDiscard={() => setUndone((n) => n + 1)} />;
}

function KeyFields({ keys, canEdit, lockedReason, notice, inUse, status, services, webhooks, state, action, saving, onDiscard }: ApiKeysProps & { state: FormState; action: (fd: FormData) => void; saving: boolean; onDiscard: () => void }) {
  const view = new Map(keys.map((k) => [k.name, k]));
  const chosen = (n: string) => (view.get(n)!.source === "saved" ? view.get(n)!.display : "");
  const [mode, setMode] = useState(chosen("PAYMENT_MODE"));
  const [dirty, setDirty] = useState(false);
  const inUseMode = (mode || view.get("PAYMENT_MODE")!.display).toLowerCase();
  const [open, setOpen] = useState<Record<string, boolean>>({ phonepe: inUseMode === "phonepe", razorpay: inUseMode === "razorpay", tripjack: true });
  const toggle = (k: string) => () => setOpen((o) => ({ ...o, [k]: !o[k] }));

  useEffect(() => {
    if (state?.ok) setDirty(false);
    // A mistake inside a folded card would otherwise be out of sight.
    if (state?.errors) {
      const bad = new Set(Object.keys(state.errors).map((n) => DEF.get(n)?.group));
      setOpen((o) => ({ ...o, ...Object.fromEntries([...bad].filter(Boolean).map((g) => [g, true])) }));
    }
  }, [state]);

  const fields = (names: string[]) => (
    <div className="grid gap-4 sm:grid-cols-2">
      {names.map((name) => {
        const d = DEF.get(name)!;
        const k = view.get(name)!;
        const hint = k.unreadable ? (
          <span className="font-medium text-rose-600">The saved value can&apos;t be read because the server&apos;s secret changed. Enter it again.</span>
        ) : (
          <>
            {k.source === "env" && "Using the server's own value (extra.env). "}
            {d.hint}
          </>
        );
        return (
          <Field key={name} label={d.label} hint={hint} error={state?.errors?.[name]}>
            {d.kind === "select" ? (
              <Select name={name} defaultValue={chosen(name)} disabled={!canEdit} aria-label={d.label}>
                <option value="">{k.source === "env" ? `Server's own setting (${k.display})` : "Not chosen here"}</option>
                {d.options!.map(([v, t]) => (
                  <option key={v} value={v}>
                    {t}
                  </option>
                ))}
              </Select>
            ) : d.secret ? (
              <>
                <Input name={name} type="password" autoComplete="new-password" placeholder={k.display ? `${k.display}  (leave empty to keep)` : "Paste here"} disabled={!canEdit} className="font-mono" aria-label={d.label} />
                {k.source === "saved" && <Checkbox name={`${name}__clear`} disabled={!canEdit} label="Remove the saved value" className="mt-2 text-xs" />}
              </>
            ) : (
              <Input name={name} defaultValue={chosen(name)} placeholder={k.source === "env" ? k.display : d.placeholder} disabled={!canEdit} autoComplete="off" className="font-mono" aria-label={d.label} />
            )}
          </Field>
        );
      })}
    </div>
  );

  const choices = [
    { v: "phonepe", t: "PhonePe", d: status.phonepe.text },
    { v: "razorpay", t: "Razorpay", d: status.razorpay.text },
    { v: "mock", t: "Sandbox page", d: "For testing. No money moves" },
    { v: "", t: "Server's own setting", d: view.get("PAYMENT_MODE")!.source === "env" ? `extra.env says ${view.get("PAYMENT_MODE")!.display}` : "Whatever extra.env says" },
  ];
  const httpsFirst = !webhooks.https && <Alert tone="warning">The site&apos;s address (APP_URL) isn&apos;t an https:// one yet. Set it on the server before you use this webhook address.</Alert>;

  return (
    <form
      // Not `action`: React resets such a form after every save, and a list then shows its first choice instead
      // of the saved one, so the next save would quietly switch the payment provider back.
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }}
      onChange={() => setDirty(true)}
      className="space-y-5"
      noValidate
    >
      {!canEdit && lockedReason && <Alert tone="warning">{lockedReason}</Alert>}
      {notice && <Alert tone="warning">{notice}</Alert>}
      {state && !state.ok && <Alert tone="error">{state.message ?? "Nothing was saved. Please check the marked fields."}</Alert>}

      <section className="rounded-2xl border border-ink-100 bg-white p-5 shadow-soft">
        <h2 className="text-[15px] font-bold text-ink-900">Take payments with</h2>
        <p className="mt-0.5 text-sm text-ink-600">{inUse}</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Take payments with">
          {choices.map((c) => (
            <label key={c.v} className={cn("flex items-start gap-3 rounded-xl border p-3.5 transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-500", canEdit ? "cursor-pointer" : "opacity-60", mode === c.v ? "border-brand-500 bg-brand-50/50 ring-1 ring-brand-500" : "border-ink-200 hover:border-ink-300")}>
              <input
                type="radio"
                name="PAYMENT_MODE"
                value={c.v}
                checked={mode === c.v}
                disabled={!canEdit}
                onChange={() => {
                  setMode(c.v);
                  if (c.v === "phonepe" || c.v === "razorpay") setOpen((o) => ({ ...o, [c.v]: true }));
                }}
                className="mt-0.5 h-4 w-4 shrink-0 accent-brand-600"
              />
              <span>
                <span className="block text-sm font-semibold text-ink-900">{c.t}</span>
                <span className="block text-xs text-ink-500">{c.d}</span>
              </span>
            </label>
          ))}
        </div>
        {state?.errors?.PAYMENT_MODE && <p className="mt-2 text-xs font-medium text-rose-600">{state.errors.PAYMENT_MODE}</p>}
        <p className="mt-3 text-xs text-ink-500">When you switch, keep the other provider&apos;s keys. Refunds of its payments still need them.</p>
      </section>

      <Card title="PhonePe" status={status.phonepe} open={open.phonepe} onToggle={toggle("phonepe")}>
        {fields(inGroup("phonepe"))}
        <div className="space-y-2">
          {httpsFirst}
          <UrlRow label="Webhook address" url={webhooks.phonepe} />
          <p className="text-xs leading-relaxed text-ink-500">
            In the PhonePe Business Dashboard open Developer Settings &gt; Webhook &gt; Create Webhook. Choose SHA, paste this address, pick a username and password, and enter the same two above. Do it once with Test Mode on and once with it off. Events: checkout.order.completed, checkout.order.failed, pg.refund.completed and pg.refund.failed.
          </p>
        </div>
        {canEdit && <TestButton action={testPhonepeAction} label="Test PhonePe connection" dirty={dirty} />}
      </Card>

      <Card title="Razorpay" status={status.razorpay} open={open.razorpay} onToggle={toggle("razorpay")}>
        {fields(inGroup("razorpay"))}
        <div className="space-y-2">
          {httpsFirst}
          <UrlRow label="Webhook address" url={webhooks.razorpay} />
          <UrlRow label="Also works (the address the old app used)" url={webhooks.razorpayOld} />
          <p className="text-xs leading-relaxed text-ink-500">In the Razorpay Dashboard, add a webhook with this address, the events payment.captured, payment.failed and order.paid, and a secret that you also enter above.</p>
        </div>
        {canEdit && <TestButton action={testRazorpayAction} label="Test Razorpay connection" dirty={dirty} />}
      </Card>

      <Card title="TripJack" sub="Flights, hotels, cabs and TripSafe insurance" status={status.tripjack} open={open.tripjack} onToggle={toggle("tripjack")}>
        {fields(["SUPPLIER_MODE", "TRIPJACK_API_KEY", "TRIPJACK_PAY_USER_ID"])}
        <div>
          <h3 className="text-sm font-bold text-ink-900">Server addresses</h3>
          <p className="mt-0.5 text-xs text-ink-500">TripJack gives separate test and live addresses. An empty one means the test server.</p>
          <ul className="mb-4 mt-3 flex flex-wrap gap-2">
            {services.map((s) => (
              <li key={s.label}>
                <Badge tone={s.live ? "positive" : "attention"}>
                  {s.label}: {s.live ? "live" : "test"}
                </Badge>
              </li>
            ))}
          </ul>
          {fields(SERVERS)}
        </div>
        {canEdit && <TestButton action={testTripjackAction} label="Test TripJack connection" dirty={dirty} />}
      </Card>

      <p className="text-xs text-ink-500">Saved secrets are encrypted, and only their last four characters are shown. To go live, enter the live payment keys and TripJack&apos;s live addresses, then save them together.</p>
      <SaveBar dirty={dirty} saving={saving} disabled={!canEdit} label="Save API keys" onDiscard={onDiscard} />
    </form>
  );
}
