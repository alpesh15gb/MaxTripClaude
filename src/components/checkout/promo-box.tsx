"use client";
import { useActionState, useRef, useState } from "react";
import { flushSync, useFormStatus } from "react-dom";
import { BadgeCheck, Tag, X } from "lucide-react";
import { applyPromoAction, removePromoAction, type ActionState } from "@/app/actions/booking";
import { Spinner } from "@/components/ui/spinner";
import { cn, money } from "@/lib/format";

export interface PromoChip {
  code: string;
  title: string;
  description: string | null;
}

export function PromoBox({ bookingId, applied, discount, promos }: { bookingId: string; applied: string | null; discount: number; promos: PromoChip[] }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(applyPromoAction, undefined);
  const [code, setCode] = useState("");
  const formRef = useRef<HTMLFormElement>(null);

  if (applied) {
    return (
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white text-emerald-600 shadow-sm">
              <BadgeCheck className="h-5 w-5" />
            </span>
            <div>
              <p className="font-bold text-emerald-900">
                <span className="font-mono tracking-wide">{applied}</span> applied
              </p>
              <p className="text-sm text-emerald-800">You save {money(discount)} on this booking</p>
            </div>
          </div>
          <form action={removePromoAction}>
            <input type="hidden" name="bookingId" value={bookingId} />
            <RemoveButton code={applied} />
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-ink-100 bg-white p-5 shadow-soft">
      <h2 className="flex items-center gap-2 text-base font-bold text-ink-900">
        <Tag className="h-4 w-4 text-accent-500" /> Offers & promo codes
      </h2>
      <form ref={formRef} action={action} className="mt-3 flex gap-2">
        <input type="hidden" name="bookingId" value={bookingId} />
        <label htmlFor="promo-code" className="sr-only">
          Promo code
        </label>
        <input
          id="promo-code"
          name="code"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder="Enter promo code"
          autoComplete="off"
          className="h-11 min-w-0 flex-1 rounded-xl border border-ink-200 bg-white px-3.5 font-mono text-sm uppercase tracking-wide text-ink-900 placeholder:font-sans placeholder:normal-case placeholder:tracking-normal placeholder:text-ink-400 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/15"
        />
        <button type="submit" disabled={pending} className="inline-flex h-11 items-center gap-2 rounded-xl bg-ink-900 px-4 text-sm font-semibold text-white transition hover:bg-ink-800 disabled:opacity-60">
          {pending && <Spinner className="h-4 w-4" />} Apply
        </button>
      </form>
      {state?.error && (
        <p role="alert" className="mt-2 text-xs font-medium text-rose-600">
          {state.error}
        </p>
      )}
      {promos.length > 0 && (
        <ul className="mt-4 space-y-2">
          {promos.map((p) => (
            <li key={p.code}>
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  flushSync(() => setCode(p.code));
                  formRef.current?.requestSubmit();
                }}
                className={cn(
                  "group flex w-full items-start gap-3 rounded-xl border border-dashed border-accent-300 bg-accent-50/50 p-3 text-left transition hover:border-accent-400 hover:bg-accent-50",
                  pending && code === p.code && "opacity-70",
                )}
              >
                <span className="rounded-md bg-white px-2 py-1 font-mono text-xs font-bold tracking-wide text-accent-700 shadow-sm ring-1 ring-accent-200">{p.code}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-ink-900">{p.title}</span>
                  {p.description && <span className="block text-xs text-ink-500">{p.description}</span>}
                </span>
                <span className="self-center text-xs font-bold text-brand-600 group-hover:text-brand-700">Apply</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function RemoveButton({ code }: { code: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className="inline-flex h-9 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-100" aria-label={`Remove promo ${code}`}>
      {pending ? <Spinner className="h-4 w-4" /> : <X className="h-4 w-4" />} Remove
    </button>
  );
}
