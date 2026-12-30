"use client";
// "Secure your trip" box on the flight checkout: TripSafe travel insurance as an optional add-on.
// Nothing is preselected; the shopper picks a plan or says no.
import { Check, ShieldCheck } from "lucide-react";
import { cn, money } from "@/lib/format";

export interface CoverOfferView {
  id: string;
  name: string;
  insurer: string;
  price: number;
  sumInsured?: string;
  highlights: string[];
  covers: { label: string; amount: string }[];
  recommended: boolean;
}

export interface CoverProps {
  international: boolean;
  destination: string;
  offers: CoverOfferView[];
  selected: string | null;
}

export function TripCover({
  international,
  offers,
  value,
  onChange,
  pax,
}: CoverProps & { value: string | null | undefined; onChange: (id: string | null) => void; pax: number }) {
  const lines = (o: CoverOfferView) => (o.highlights.length ? o.highlights : o.covers.map((c) => `${c.label} up to ${c.amount}`)).slice(0, 3);
  return (
    <section className="overflow-hidden rounded-2xl border border-emerald-200 bg-white shadow-soft" aria-labelledby="cover-title">
      <div className="flex items-start gap-3 bg-gradient-to-r from-emerald-50 to-white p-5 sm:p-6">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-emerald-600 text-white">
          <ShieldCheck className="h-5 w-5" />
        </span>
        <div>
          <h2 id="cover-title" className="text-base font-bold text-ink-900">
            Secure your trip with travel insurance
          </h2>
          <p className="text-sm text-ink-600">
            {international
              ? "Medical emergencies abroad, lost baggage, trip delays and more, for everyone on this booking."
              : "Flight delays, missed connections, lost baggage and accidents, for everyone on this booking."}
          </p>
        </div>
      </div>
      <div className="space-y-2.5 p-5 pt-3 sm:p-6 sm:pt-3" role="radiogroup" aria-labelledby="cover-title">
        {offers.map((o) => {
          const on = value === o.id;
          return (
            <label
              key={o.id}
              className={cn(
                "flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition",
                on ? "border-emerald-500 bg-emerald-50/60 ring-2 ring-emerald-500/20" : "border-ink-200 hover:border-ink-300",
              )}
            >
              <input type="radio" name="cover" className="mt-1 h-4 w-4 accent-emerald-600" checked={on} onChange={() => onChange(o.id)} />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                  <span className="font-bold text-ink-900">
                    {o.name}
                    {o.recommended && offers.length > 1 && <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">Recommended</span>}
                  </span>
                  <span className="text-sm font-extrabold text-ink-900 tabular">
                    {money(o.price)} <span className="font-medium text-ink-500">{pax > 1 ? `for ${pax} travellers` : "for 1 traveller"}</span>
                  </span>
                </span>
                <span className="block text-xs text-ink-500">
                  {o.insurer}
                  {o.sumInsured ? ` · cover up to ${o.sumInsured}` : ""}
                </span>
                {lines(o).length > 0 && (
                  <span className="mt-1.5 grid gap-1 text-xs text-ink-700 sm:grid-cols-3">
                    {lines(o).map((h) => (
                      <span key={h} className="flex items-start gap-1">
                        <Check className="mt-0.5 h-3 w-3 shrink-0 text-emerald-600" /> {h}
                      </span>
                    ))}
                  </span>
                )}
              </span>
            </label>
          );
        })}
        <label className={cn("flex cursor-pointer items-center gap-3 rounded-xl border p-3.5 text-sm transition", value === null ? "border-ink-400 bg-ink-50" : "border-ink-200 hover:border-ink-300")}>
          <input type="radio" name="cover" className="h-4 w-4 accent-ink-600" checked={value === null} onChange={() => onChange(null)} />
          <span className="text-ink-700">No thanks, I&apos;ll travel without insurance</span>
        </label>
        <p className="pt-1 text-xs text-ink-500">
          Issued by TripSafe after your ticket is confirmed, to the email you give below. The price includes GST and is set by each traveller&apos;s age, so we ask for dates of birth. If the policy
          can&apos;t be issued, we refund its amount. Not refundable once issued.
        </p>
      </div>
    </section>
  );
}
