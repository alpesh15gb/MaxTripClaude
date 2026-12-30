"use client";
import { OFFER } from "@/lib/site/offer";
import { useActionState, useState, type ReactNode } from "react";
import { Armchair, CalendarClock, Car, ClipboardCheck, Hotel, IndianRupee, Lightbulb, ShieldCheck, Star } from "lucide-react";
import { Alert } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { cn, money } from "@/lib/format";
import { savePolicyAction, type PolicyState } from "@/app/corporate/_actions/policy";

export interface PolicyValues {
  maxCabin: string;
  maxFlightFare: number;
  maxHotelPerNight: number;
  maxHotelStars: number;
  minAdvanceDays: number;
  approvalMode: string;
  allowedCabTypes: string[];
  insuranceMandatory: boolean;
}

const CABINS = [
  { v: "ECONOMY", l: "Economy" },
  { v: "PREMIUM_ECONOMY", l: "Premium economy" },
  { v: "BUSINESS", l: "Business" },
  { v: "FIRST", l: "First" },
];
const CAB_TYPES = [
  { v: "HATCHBACK", l: "Hatchback", e: "Swift, i20" },
  { v: "SEDAN", l: "Sedan", e: "Dzire, Etios" },
  { v: "SUV", l: "SUV", e: "Ertiga, Innova" },
  { v: "PREMIUM", l: "Premium", e: "Camry, E-Class" },
  { v: "TEMPO", l: "Tempo traveller", e: "12+ seats" },
];
const MODES = [
  { v: "OUT_OF_POLICY", l: "Only when out of policy", b: "Trips inside the rules are booked instantly. Anything outside goes to the approver." },
  { v: "ALWAYS", l: "Always", b: "Every trip waits for an approver, even when it's inside the rules." },
  { v: "NEVER", l: "Never", b: "Nothing waits. Out-of-policy trips are booked and flagged in reports." },
];

function Row({ icon, title, help, example, error, children }: { icon: ReactNode; title: string; help: string; example: ReactNode; error?: string; children: ReactNode }) {
  return (
    <div className="grid gap-4 px-5 py-6 sm:px-6 lg:grid-cols-[1fr_1.1fr] lg:gap-10">
      <div className="flex gap-3.5">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600">{icon}</span>
        <div>
          <p className="font-bold text-ink-900">{title}</p>
          <p className="mt-0.5 text-sm leading-relaxed text-ink-500">{help}</p>
        </div>
      </div>
      <div>
        {children}
        {error && <p className="mt-1.5 text-xs font-medium text-rose-600">{error}</p>}
        <p className="mt-3 flex gap-2 rounded-xl bg-ink-50 px-3 py-2.5 text-[13px] leading-relaxed text-ink-600" aria-live="polite">
          <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
          <span>{example}</span>
        </p>
      </div>
    </div>
  );
}

function Money({ name, value, onChange, disabled, label }: { name: string; value: number; onChange: (n: number) => void; disabled: boolean; label: string }) {
  return (
    <div className="relative max-w-xs">
      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-ink-500">₹</span>
      <input
        name={name}
        aria-label={label}
        inputMode="numeric"
        disabled={disabled}
        value={value ? value.toLocaleString("en-IN") : ""}
        onChange={(e) => onChange(Number(e.target.value.replace(/\D/g, "")) || 0)}
        className="block h-11 w-full rounded-xl border border-ink-200 bg-white pl-8 pr-3.5 text-sm font-semibold text-ink-900 tabular focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/15 disabled:bg-ink-50 disabled:text-ink-600"
      />
    </div>
  );
}

function Segmented({ name, options, value, onChange, disabled }: { name: string; options: { v: string; l: string }[]; value: string; onChange: (v: string) => void; disabled: boolean }) {
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup">
      {options.map((o) => (
        <label
          key={o.v}
          className={cn(
            "inline-flex h-11 cursor-pointer items-center rounded-xl border px-4 text-sm font-semibold transition has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-brand-500/20",
            value === o.v ? "border-brand-500 bg-brand-50 text-brand-700" : "border-ink-200 bg-white text-ink-700 hover:border-ink-300",
            disabled && "cursor-default",
          )}
        >
          <input type="radio" name={name} value={o.v} checked={value === o.v} onChange={() => onChange(o.v)} disabled={disabled} className="sr-only" />
          {o.l}
        </label>
      ))}
      {disabled && <input type="hidden" name={name} value={value} />}
    </div>
  );
}

export function PolicyForm({ initial, editable }: { initial: PolicyValues; editable: boolean }) {
  const [state, action] = useActionState<PolicyState, FormData>(savePolicyAction, undefined);
  const [p, setP] = useState(initial);
  const set = <K extends keyof PolicyValues>(k: K, v: PolicyValues[K]) => setP((x) => ({ ...x, [k]: v }));
  const fe = state?.fieldErrors ?? {};
  const ro = !editable;
  const cabin = CABINS.find((c) => c.v === p.maxCabin)?.l ?? "Economy";
  const higherCabin = CABINS[CABINS.findIndex((c) => c.v === p.maxCabin) + 1]?.l;
  const exampleFare = Math.round((p.maxFlightFare * 1.18) / 100) * 100;
  const exampleHotel = Math.round((p.maxHotelPerNight * 0.85) / 100) * 100;
  const mode = MODES.find((m) => m.v === p.approvalMode) ?? MODES[0];
  const allowed = CAB_TYPES.filter((c) => p.allowedCabTypes.includes(c.v)).map((c) => (c.v === "SUV" ? "SUV" : c.l.toLowerCase()));
  const dirty = JSON.stringify(p) !== JSON.stringify(initial);

  return (
    <form action={action}>
      {state?.ok && !dirty && (
        <Alert tone="success" className="mb-5" title="Policy saved">
          New bookings are checked against these rules straight away.
        </Alert>
      )}
      {state?.error && (
        <Alert tone="error" className="mb-5">
          {state.error}
        </Alert>
      )}
      <div className="divide-y divide-ink-100 rounded-2xl border border-ink-100 bg-white shadow-soft">
        <div className="px-5 py-4 sm:px-6">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-ink-400">Flights</p>
        </div>
        <Row
          icon={<Armchair className="h-5 w-5" />}
          title="Highest cabin class"
          help="The best cabin travellers can book without approval."
          example={
            <>
              Booking <b>{cabin}</b> is fine.{higherCabin ? <> Picking <b>{higherCabin}</b> or above needs approval.</> : " Every cabin is allowed."}
            </>
          }
        >
          <Segmented name="maxCabin" options={CABINS} value={p.maxCabin} onChange={(v) => set("maxCabin", v)} disabled={ro} />
        </Row>
        <Row
          icon={<IndianRupee className="h-5 w-5" />}
          title="Maximum flight fare per traveller"
          help="Total fare per person, including taxes and fees. Return trips count both legs."
          error={fe.maxFlightFare}
          example={
            <>
              A {money(exampleFare)} fare for one person is over the {money(p.maxFlightFare)} limit, so it&apos;s flagged as out of policy.
            </>
          }
        >
          <Money name="maxFlightFare" label="Maximum flight fare" value={p.maxFlightFare} onChange={(n) => set("maxFlightFare", n)} disabled={ro} />
        </Row>
        <Row
          icon={<CalendarClock className="h-5 w-5" />}
          title="Book at least this many days ahead"
          help="Last-minute bookings usually cost more. Applies to flights, hotels and cabs."
          error={fe.minAdvanceDays}
          example={
            p.minAdvanceDays > 0 ? (
              <>
                A trip {p.minAdvanceDays === 1 ? "today" : p.minAdvanceDays === 2 ? "tomorrow" : `${p.minAdvanceDays - 1} days from now`} is out of policy. Booking {p.minAdvanceDays} or more days ahead keeps it within policy.
              </>
            ) : (
              <>No advance-booking rule — same-day trips are within policy.</>
            )
          }
        >
          <div className="flex items-center gap-2">
            <input
              name="minAdvanceDays"
              type="number"
              min={0}
              max={90}
              aria-label="Minimum days in advance"
              disabled={ro}
              value={p.minAdvanceDays}
              onChange={(e) => set("minAdvanceDays", Math.max(0, Math.min(90, Number(e.target.value) || 0)))}
              className="block h-11 w-24 rounded-xl border border-ink-200 bg-white px-3.5 text-sm font-semibold tabular focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/15 disabled:bg-ink-50"
            />
            <span className="text-sm text-ink-600">days</span>
          </div>
        </Row>

        <div className="px-5 py-4 sm:px-6">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-ink-400">Hotels</p>
        </div>
        <Row
          icon={<Hotel className="h-5 w-5" />}
          title="Maximum hotel rate per night"
          help="Per room, per night, including taxes."
          error={fe.maxHotelPerNight}
          example={
            <>
              A 2-night stay at {money(exampleHotel)} a night ({money(exampleHotel * 2)} in all) is within policy. Above {money(p.maxHotelPerNight)} a night needs approval.
            </>
          }
        >
          <Money name="maxHotelPerNight" label="Maximum hotel rate per night" value={p.maxHotelPerNight} onChange={(n) => set("maxHotelPerNight", n)} disabled={ro} />
        </Row>
        <Row
          icon={<Star className="h-5 w-5" />}
          title="Highest hotel star rating"
          help="Keeps stays practical even when a pricier hotel is on offer."
          example={p.maxHotelStars >= 5 ? <>Any hotel up to 5 stars is within policy.</> : <>A {p.maxHotelStars}-star hotel is fine; a {p.maxHotelStars + 1}-star hotel needs approval, even if it&apos;s under the price limit.</>}
        >
          <Segmented name="maxHotelStars" options={[1, 2, 3, 4, 5].map((n) => ({ v: String(n), l: `${n}★` }))} value={String(p.maxHotelStars)} onChange={(v) => set("maxHotelStars", Number(v))} disabled={ro} />
        </Row>

        <div className="px-5 py-4 sm:px-6">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-ink-400">{OFFER.insurance ? "Cabs & insurance" : "Cabs"}</p>
        </div>
        <Row
          icon={<Car className="h-5 w-5" />}
          title="Allowed cab types"
          help="Travellers only see these as within policy."
          error={fe.allowedCabTypes}
          example={allowed.length ? <>Travellers can book a {joinWords(allowed)} without approval.</> : <>Choose at least one cab type.</>}
        >
          <div className="grid gap-2 sm:grid-cols-2">
            {CAB_TYPES.map((c) => {
              const on = p.allowedCabTypes.includes(c.v);
              return (
                <label key={c.v} className={cn("flex cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2.5 transition has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-brand-500/20", on ? "border-brand-500 bg-brand-50/60" : "border-ink-200 hover:border-ink-300", ro && "cursor-default")}>
                  <input
                    type="checkbox"
                    name="allowedCabTypes"
                    value={c.v}
                    checked={on}
                    disabled={ro}
                    onChange={() => set("allowedCabTypes", on ? p.allowedCabTypes.filter((x) => x !== c.v) : [...p.allowedCabTypes, c.v])}
                    className="h-4 w-4 accent-brand-600"
                  />
                  <span>
                    <span className="block text-sm font-semibold text-ink-900">{c.l}</span>
                    <span className="block text-xs text-ink-500">{c.e}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </Row>
        {OFFER.insurance ? (
        <Row
          icon={<ShieldCheck className="h-5 w-5" />}
          title="Insurance for international trips"
          help="Make travel insurance a must for anyone flying abroad."
          example={p.insuranceMandatory ? <>Someone flying Bengaluru → Singapore is asked to add travel insurance before checkout.</> : <>Insurance is optional — travellers choose for themselves.</>}
        >
          <label className={cn("inline-flex cursor-pointer items-center gap-3", ro && "cursor-default")}>
            <span className="relative inline-flex">
              <input type="checkbox" name="insuranceMandatory" checked={p.insuranceMandatory} disabled={ro} onChange={(e) => set("insuranceMandatory", e.target.checked)} className="peer sr-only" />
              <span className="h-7 w-12 rounded-full bg-ink-200 transition peer-checked:bg-brand-600 peer-focus-visible:ring-4 peer-focus-visible:ring-brand-500/20" />
              <span className="absolute left-1 top-1 h-5 w-5 rounded-full bg-white shadow transition peer-checked:translate-x-5" />
            </span>
            <span className="text-sm font-semibold text-ink-800">{p.insuranceMandatory ? "Required abroad" : "Optional"}</span>
          </label>
        </Row>
        ) : p.insuranceMandatory && <input type="hidden" name="insuranceMandatory" value="on" /> /* kept as it was while insurance is off */}

        <div className="px-5 py-4 sm:px-6">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-ink-400">Approvals</p>
        </div>
        <Row icon={<ClipboardCheck className="h-5 w-5" />} title="When do trips need approval?" help="Approvals go to each employee's approver. Admins can approve anyone." example={mode.b}>
          <div className="space-y-2">
            {MODES.map((m) => (
              <label key={m.v} className={cn("flex cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-3 transition has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-brand-500/20", p.approvalMode === m.v ? "border-brand-500 bg-brand-50/60" : "border-ink-200 hover:border-ink-300", ro && "cursor-default")}>
                <input type="radio" name="approvalMode" value={m.v} checked={p.approvalMode === m.v} disabled={ro} onChange={() => set("approvalMode", m.v)} className="h-4 w-4 accent-brand-600" />
                <span className="text-sm font-semibold text-ink-900">{m.l}</span>
              </label>
            ))}
          </div>
        </Row>
      </div>

      {editable && (
        <div className="sticky bottom-0 z-10 -mx-4 mt-6 border-t border-ink-100 bg-white/90 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0">
          <div className="flex items-center justify-end gap-3">
            {dirty && <span className="hidden text-sm text-ink-500 sm:inline">You have unsaved changes</span>}
            {dirty && (
              <button type="button" onClick={() => setP(initial)} className="h-11 rounded-xl px-4 text-sm font-semibold text-ink-600 hover:bg-ink-100">
                Discard
              </button>
            )}
            <SubmitButton size="md" className="h-12 px-6" pendingText="Saving…" disabled={!dirty}>
              Save policy
            </SubmitButton>
          </div>
        </div>
      )}
    </form>
  );
}

function joinWords(w: string[]) {
  return w.length <= 1 ? w.join("") : `${w.slice(0, -1).join(", ")} or ${w.at(-1)}`;
}
