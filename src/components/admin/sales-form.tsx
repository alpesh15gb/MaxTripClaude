"use client";
import { startTransition, useActionState, useEffect, useState } from "react";
import { Alert, Badge } from "@/components/ui";
import { saveSalesAction, type FormState } from "@/lib/admin/actions/settings";
import { toast } from "./client";
import { SaveBar } from "./sections";
import { Panel } from "./ui";

export interface SaleRow {
  id: string;
  label: string;
  online: boolean;
  /** Why it takes requests even while it is switched on. */
  blocked?: string;
}

export function SalesForm({ rows }: { rows: SaleRow[] }) {
  const [state, action, saving] = useActionState<FormState, FormData>(saveSalesAction, null);
  const saved = Object.fromEntries(rows.map((r) => [r.id, r.online]));
  const [on, setOn] = useState<Record<string, boolean>>(saved);
  const key = JSON.stringify(saved);
  const [seen, setSeen] = useState(key);
  if (seen !== key) {
    setSeen(key);
    setOn(saved);
  }
  useEffect(() => {
    if (state?.ok) toast(state.message ?? "Saved");
  }, [state]);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData();
        for (const r of rows) if (on[r.id]) fd.set(r.id, "on");
        startTransition(() => action(fd));
      }}
      className="space-y-5"
    >
      {state?.message && !state.ok && <Alert tone="error">{state.message}</Alert>}
      <Panel title="What customers pay for online" sub="Switch a product off and customers can still search it and see prices, but they send a request instead of paying. Requests arrive under Enquiries and by email.">
        <ul className="divide-y divide-ink-100">
          {rows.map((r) => (
            <li key={r.id} className="py-1">
              <label className="flex min-h-14 cursor-pointer items-center gap-4">
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold text-ink-900">{r.label}</span>
                  <span className="block text-xs text-ink-500">{on[r.id] ? r.blocked ?? "Customers pay online" : "Customers send a request and you call them back"}</span>
                </span>
                {on[r.id] && r.blocked ? <Badge tone="attention">Requests only</Badge> : null}
                <input type="checkbox" role="switch" checked={!!on[r.id]} onChange={(e) => setOn((x) => ({ ...x, [r.id]: e.target.checked }))} aria-label={`${r.label}: customers pay online`} className="h-5 w-5 shrink-0 rounded accent-brand-600" />
              </label>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-ink-500">Someone who is already on the payment page can still finish that payment.</p>
      </Panel>
      <SaveBar dirty={rows.some((r) => on[r.id] !== r.online)} saving={saving} onDiscard={() => setOn(saved)} />
    </form>
  );
}
