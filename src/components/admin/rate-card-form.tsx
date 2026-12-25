"use client";
import { useActionState, useEffect } from "react";
import { Alert, Checkbox } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { cn } from "@/lib/format";
import { saveRateCardAction, type RateFormState } from "@/lib/admin/actions/insurance";
import { PLAN_IDS, PLAN_NAME, type RateCard } from "@/lib/providers/tripsafe/plans";
import { toast } from "./client";

const cell = "w-full rounded-lg border bg-white px-2.5 py-1.5 text-right text-sm tabular text-ink-900 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100";

export function RateCardForm({ card }: { card: RateCard }) {
  const [state, action] = useActionState<RateFormState, FormData>(saveRateCardAction, null);
  useEffect(() => {
    if (state?.ok) toast(state.message ?? "Saved");
  }, [state]);
  const err = (k: string) => state?.errors?.[k];
  const box = (k: string) => cn(cell, err(k) ? "border-rose-400" : "border-ink-200");
  const from = (i: number) => (i === 0 ? 1 : card.bands[i - 1] + 1);

  return (
    <form action={action} className="space-y-5" noValidate>
      <input type="hidden" name="bandCount" value={card.bands.length} />
      <input type="hidden" name="ageCount" value={card.ageLoading.length} />
      {state?.message && !state.ok && <Alert tone="error">{state.message}</Alert>}

      <div className="relative overflow-x-auto rounded-xl border border-ink-100">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="bg-ink-50 text-left text-xs text-ink-500">
            <tr>
              <th scope="col" className="px-3 py-2.5 font-semibold">Trip length (days, up to)</th>
              {PLAN_IDS.map((p) => (
                <th key={p} scope="col" className="px-3 py-2.5 text-right font-semibold text-ink-700">{PLAN_NAME[p]}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-100">
            {card.bands.map((b, i) => (
              <tr key={i}>
                <td className="px-3 py-2">
                  <div className="flex items-center gap-2">
                    <span className="w-12 shrink-0 text-xs text-ink-500">{from(i)} to</span>
                    <input name={`band.${i}`} defaultValue={b} inputMode="numeric" aria-label={`Band ${i + 1} up to days`} className={cn(box(`band.${i}`), "w-20")} title={err(`band.${i}`)} />
                  </div>
                  {err(`band.${i}`) && <p className="mt-1 text-[11px] text-rose-600">{err(`band.${i}`)}</p>}
                </td>
                {PLAN_IDS.map((p) => (
                  <td key={p} className="px-2 py-2">
                    <div className="relative">
                      <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-ink-400">₹</span>
                      <input
                        name={`price.${p}.${i}`}
                        defaultValue={card.prices[p][i]}
                        inputMode="decimal"
                        aria-label={`${PLAN_NAME[p]}, trips up to ${b} days`}
                        className={cn(box(`price.${p}.${i}`), "pl-6")}
                        title={err(`price.${p}.${i}`)}
                      />
                    </div>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div>
        <p className="text-sm font-bold text-ink-900">Age loading</p>
        <p className="text-xs text-ink-500">Extra charge on the price above, by the traveller&apos;s age. Travellers older than the last row can&apos;t buy online.</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {card.ageLoading.map((a, i) => (
            <div key={i} className="rounded-xl border border-ink-100 p-3">
              <label className="block text-xs text-ink-500">
                Up to age
                <input name={`age.${i}.upTo`} defaultValue={a.upTo} inputMode="numeric" className={cn(box(`age.${i}.upTo`), "mt-1")} />
              </label>
              <label className="mt-2 block text-xs text-ink-500">
                Extra %
                <input name={`age.${i}.pct`} defaultValue={a.pct} inputMode="decimal" className={cn(box(`age.${i}.pct`), "mt-1")} />
              </label>
              {(err(`age.${i}.upTo`) || err(`age.${i}.pct`)) && <p className="mt-1 text-[11px] text-rose-600">{err(`age.${i}.upTo`) || err(`age.${i}.pct`)}</p>}
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-xl bg-ink-50 p-4">
        <Checkbox name="confirmed" defaultChecked={card.confirmed} label="These are TripJack's confirmed TripSafe rates" />
        <p className="mt-1 pl-7 text-xs text-ink-500">In live mode, insurance is sold only once this is ticked. Your margin from Margins &amp; markups is added on top.</p>
      </div>

      <SubmitButton size="sm" pendingText="Saving…">
        Save rates
      </SubmitButton>
    </form>
  );
}
