"use client";
// One form for both services. It is short on purpose: what the travel desk needs to call back with
// a real plan and price, and nothing a customer has to look up first.
import { useActionState, useEffect, useRef, useState } from "react";
import { CheckCircle2, Headset, Phone } from "lucide-react";
import { sendEnquiry, type EnquiryState } from "@/app/actions/enquiry";
import { Alert, Checkbox, Field, Input, Select, Textarea } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { BUDGETS, HOTEL_TYPES, TOUR_IDEAS, VISA_COUNTRIES, VISA_PURPOSES } from "@/lib/enquiry-options";
import { OFFER } from "@/lib/site/offer";
import { cn } from "@/lib/format";
import { Maxi } from "@/components/maxi";
import { ConsentBox, PrivacyLink, TermsLink } from "@/components/legal/consent-box";

export interface EnquiryPrefill {
  name?: string;
  email?: string;
  phone?: string;
  /** Nights to start the Nights box on, from a holiday idea card. */
  nights?: string;
  topic?: string;
}

export function EnquiryForm({ kind, prefill, deskPhone, deskTel, today }: { kind: "TOUR" | "VISA"; prefill: EnquiryPrefill; deskPhone: string; deskTel: string; today: string }) {
  const [state, action] = useActionState<EnquiryState, FormData>(sendEnquiry, undefined);
  const v = (k: string, d = "") => (state && !state.ok ? state.values?.[k] : undefined) ?? d;
  const err = (k: string) => (state && !state.ok ? state.errors[k] : undefined);
  const [topic, setTopic] = useState(v(kind === "TOUR" ? "destination" : "country", prefill.topic ?? ""));
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (state) top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [state]);

  if (state?.ok) {
    return (
      <div ref={top} className="scroll-mt-24 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-6 text-center sm:p-8" role="status">
        <Maxi pose="namaste" eager className="mx-auto h-24" />
        <h2 className="mt-3 flex items-center justify-center gap-2 text-xl font-extrabold text-ink-900">
          <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-600" aria-hidden /> Thanks, we have your enquiry
        </h2>
        <p className="mt-2 text-sm text-ink-600">
          Your reference is <span className="font-mono font-bold text-ink-900">{state.ref}</span>. Our travel desk will call you back, usually within a few working hours (9 AM to 9 PM, all days).
        </p>
        <p className="mt-4 text-sm text-ink-600">
          In a hurry? Call{" "}
          <a href={deskTel} className="font-bold text-brand-700 hover:underline">
            {deskPhone}
          </a>{" "}
          and quote your reference.
        </p>
      </div>
    );
  }

  const ideas = kind === "TOUR" ? TOUR_IDEAS : VISA_COUNTRIES;
  return (
    <div ref={top} className="scroll-mt-24">
      <form action={action} className="space-y-6" noValidate>
        <input type="hidden" name="kind" value={kind} />
        {/* Hidden from people; bots fill it */}
        <div className="absolute -left-[9999px] h-0 w-0 overflow-hidden" aria-hidden>
          <label>
            Website <input name="website" tabIndex={-1} autoComplete="off" />
          </label>
        </div>

        {state && !state.ok && state.message && <Alert tone="error">{state.message}</Alert>}

        <section className="space-y-4">
          <h2 className="text-sm font-bold uppercase tracking-wide text-ink-500">{kind === "TOUR" ? "Your trip" : "Your visa"}</h2>
          <Field label={kind === "TOUR" ? "Where would you like to go?" : "Which country is the visa for?"} error={err(kind === "TOUR" ? "destination" : "country")}>
            <Input
              name={kind === "TOUR" ? "destination" : "country"}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder={kind === "TOUR" ? OFFER.international ? "Dubai, Bali, Kashmir…" : "Kashmir, Kerala, Goa…" : "UAE, Schengen, UK…"}
              list={`${kind}-ideas`}
              required
              autoComplete="off"
            />
            <datalist id={`${kind}-ideas`}>
              {ideas.map((d) => (
                <option key={d} value={d} />
              ))}
            </datalist>
          </Field>
          <div className="-mt-1 flex flex-wrap gap-2">
            {ideas.slice(0, 8).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setTopic(d)}
                className={cn(
                  "rounded-full px-3 py-1.5 text-xs font-semibold ring-1 transition",
                  topic === d ? "bg-brand-600 text-white ring-brand-600" : "bg-white text-ink-700 ring-ink-200 hover:bg-ink-50",
                )}
              >
                {d}
              </button>
            ))}
          </div>

          {kind === "TOUR" ? (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Leaving from" error={err("from")}>
                  <Input name="from" defaultValue={v("from", "Hyderabad")} placeholder="City" autoComplete="address-level2" />
                </Field>
                <Field label="Travel date" error={err("date")}>
                  <Input type="date" name="date" min={today} defaultValue={v("date")} />
                </Field>
              </div>
              <Checkbox name="flexible" label="My dates are flexible" defaultChecked={v("flexible") === "on"} />
              <div className="grid grid-cols-3 gap-3">
                <Field label="Nights" error={err("nights")}>
                  <Select name="nights" defaultValue={v("nights", prefill.nights ?? "4")}>
                    {Array.from({ length: 20 }, (_, i) => i + 1).map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Adults" error={err("adults")}>
                  <Select name="adults" defaultValue={v("adults", "2")}>
                    {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                  </Select>
                </Field>
                <Field label="Children" error={err("children")}>
                  <Select name="children" defaultValue={v("children", "0")}>
                    {Array.from({ length: 7 }, (_, i) => i).map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                  </Select>
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Budget per person" error={err("budget")}>
                  <Select name="budget" defaultValue={v("budget")}>
                    <option value="">Choose a range</option>
                    {BUDGETS.map((b) => (
                      <option key={b}>{b}</option>
                    ))}
                  </Select>
                </Field>
                <Field label="Hotel" error={err("hotel")}>
                  <Select name="hotel" defaultValue={v("hotel", "Any")}>
                    {HOTEL_TYPES.map((b) => (
                      <option key={b}>{b}</option>
                    ))}
                  </Select>
                </Field>
              </div>
              <Checkbox name="flights" label="Include flights in the package" defaultChecked={state ? v("flights") === "on" : true} />
            </>
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Purpose of travel" error={err("purpose")}>
                  <Select name="purpose" defaultValue={v("purpose", "Tourist")}>
                    {VISA_PURPOSES.map((p) => (
                      <option key={p}>{p}</option>
                    ))}
                  </Select>
                </Field>
                <Field label="Planned travel date" hint="Leave empty if not decided" error={err("date")}>
                  <Input type="date" name="date" min={today} defaultValue={v("date")} />
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Travellers" error={err("travellers")}>
                  <Select name="travellers" defaultValue={v("travellers", "1")}>
                    {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                  </Select>
                </Field>
                <Field label="Nationality" error={err("nationality")}>
                  <Input name="nationality" defaultValue={v("nationality", "Indian")} />
                </Field>
              </div>
              <Field label="Passport" error={err("passport")}>
                <Select name="passport" defaultValue={v("passport", "yes")}>
                  <option value="yes">I have a valid passport</option>
                  <option value="expiring">My passport expires within 6 months</option>
                  <option value="no">I don&apos;t have a passport yet</option>
                </Select>
              </Field>
            </>
          )}
          <Field label="Anything else?" hint={kind === "TOUR" ? "Honeymoon, family trip, places you want to see, food needs…" : "Earlier refusals, a visa you already hold, dates of an event…"} error={err("notes")}>
            <Textarea name="notes" defaultValue={v("notes")} maxLength={1000} rows={3} />
          </Field>
        </section>

        <section className="space-y-4">
          <h2 className="text-sm font-bold uppercase tracking-wide text-ink-500">How we reach you</h2>
          <Field label="Full name" error={err("name")}>
            <Input name="name" defaultValue={v("name", prefill.name)} autoComplete="name" required />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Mobile number" error={err("phone")}>
              <div className="flex">
                <span className="inline-flex h-11 items-center rounded-l-xl border border-r-0 border-ink-200 bg-ink-50 px-3 text-sm font-semibold text-ink-600">+91</span>
                <Input name="phone" type="tel" inputMode="numeric" defaultValue={v("phone", prefill.phone)} autoComplete="tel-national" className="rounded-l-none" maxLength={14} required />
              </div>
            </Field>
            <Field label="Email" error={err("email")}>
              <Input name="email" type="email" defaultValue={v("email", prefill.email)} autoComplete="email" required />
            </Field>
          </div>
          {kind === "VISA" && (
            <Field label="Your city" hint="Optional. Some countries take applications by where you live." error={err("city")}>
              <Input name="city" defaultValue={v("city")} autoComplete="address-level2" />
            </Field>
          )}
        </section>

        <div className="space-y-4">
          <ConsentBox error={err("consent")} defaultChecked={v("consent") === "on"}>
            I agree to Max Travel using these details to contact me about this enquiry, as the <PrivacyLink /> explains, and to the <TermsLink />.
          </ConsentBox>
          <SubmitButton size="lg" className="w-full" pendingText="Sending…">
            {kind === "TOUR" ? "Get my holiday plan" : "Get visa help"}
          </SubmitButton>
          <p className="flex items-center justify-center gap-1.5 text-center text-xs text-ink-500">
            <Headset className="h-3.5 w-3.5" aria-hidden /> Free, no obligation. We call back from our Secunderabad office.
          </p>
          <p className="text-center text-xs text-ink-500">
            Prefer to talk now?{" "}
            <a href={deskTel} className="inline-flex items-center gap-1 font-bold text-brand-700 hover:underline">
              <Phone className="h-3 w-3" aria-hidden />
              {deskPhone}
            </a>
          </p>
        </div>
      </form>
    </div>
  );
}
