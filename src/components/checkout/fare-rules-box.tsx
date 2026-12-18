"use client";
import { useState } from "react";
import { ChevronDown, FileText, Loader2 } from "lucide-react";
import type { FareRules } from "@/lib/providers/types";
import { money } from "@/lib/format";

const KIND_LABEL = { CANCELLATION: "Cancellation", DATE_CHANGE: "Date change", NO_SHOW: "No-show" } as const;

/** The airline's cancellation and date change rules, loaded when opened. */
export function FareRulesBox({ bookingId, refundable }: { bookingId: string; refundable: boolean }) {
  const [open, setOpen] = useState(false);
  const [rules, setRules] = useState<FareRules | null>(null);
  const [loading, setLoading] = useState(false);

  async function toggle() {
    const next = !open;
    setOpen(next);
    if (next && !rules && !loading) {
      setLoading(true);
      try {
        const r = await fetch(`/api/flights/fare-rules?booking=${encodeURIComponent(bookingId)}`);
        setRules(r.ok ? ((await r.json()) as FareRules) : { routes: [], note: "We couldn't load the airline's rules just now." });
      } catch {
        setRules({ routes: [], note: "We couldn't load the airline's rules just now." });
      } finally {
        setLoading(false);
      }
    }
  }

  return (
    <div className="rounded-2xl border border-ink-100 bg-white shadow-soft">
      <button type="button" onClick={toggle} aria-expanded={open} className="flex min-h-12 w-full items-center gap-3 px-5 py-3 text-left">
        <FileText className="h-4 w-4 text-brand-600" aria-hidden />
        <span className="flex-1">
          <span className="block text-sm font-bold text-ink-900">Cancellation and date change rules</span>
          <span className="block text-xs text-ink-500">{refundable ? "Refundable fare, airline charges apply" : "Non-refundable fare"} · see the airline&apos;s fees before you pay</span>
        </span>
        <ChevronDown className={`h-4 w-4 text-ink-400 transition ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {open && (
        <div className="border-t border-ink-100 px-5 py-4 text-sm">
          {loading && (
            <p className="flex items-center gap-2 text-ink-500"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Getting the airline&apos;s rules…</p>
          )}
          {rules?.routes.map((r) => (
            <div key={r.route} className="mb-4 last:mb-0">
              {rules.routes.length > 1 && <p className="mb-2 text-xs font-bold uppercase tracking-wider text-ink-400">{r.route}</p>}
              <ul className="space-y-2">
                {r.items.map((i, n) => (
                  <li key={n} className="flex gap-3">
                    <span className="w-24 shrink-0 text-xs font-semibold text-ink-500">{KIND_LABEL[i.kind]}</span>
                    <span className="min-w-0 flex-1 text-ink-700">
                      {i.window && <span className="block text-xs text-ink-500">{i.window}</span>}
                      {i.amount !== undefined && (
                        <span className="font-semibold text-ink-900">
                          {money(i.amount)} per traveller{i.fee ? ` + ${money(i.fee)} service fee` : ""}
                        </span>
                      )}
                      {i.text && <span className="block whitespace-pre-line text-xs text-ink-600">{i.text}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {rules?.note && <p className="text-xs text-ink-500">{rules.note}</p>}
          {rules && <p className="mt-3 text-xs text-ink-400">Our booking fee isn&apos;t refunded. Date changes also cost any difference in fare.</p>}
        </div>
      )}
    </div>
  );
}
