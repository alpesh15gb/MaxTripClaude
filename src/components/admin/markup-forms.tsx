"use client";
import { useActionState, useEffect, useId, useState } from "react";
import Link from "next/link";
import { Calculator, CheckCircle2, Info } from "lucide-react";
import { Alert, Field, Input, Select } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { cn } from "@/lib/format";
import { useAirports } from "@/components/search/use-airports";
import { AIRLINES, CITIES } from "@/lib/providers/mock/data";
import { CABINS, FEE_KEYS, PRODUCT_LABEL } from "@/lib/admin/constants";
import { saveFeesAction, saveRuleAction, testPriceAction, type FormState, type TestResult } from "@/lib/admin/actions/markups";
import { useAdminHref } from "./admin-path";
import { toast } from "./client";

const inr = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");
const inr2 = (n: number) => "₹" + n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function Segmented<T extends string>({ name, value, options, onChange }: { name: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="grid h-11 rounded-xl bg-ink-100 p-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }} role="radiogroup">
      {options.map((o) => (
        <label key={o.value} className={cn("grid cursor-pointer place-items-center rounded-lg px-2 text-sm font-semibold transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-500", value === o.value ? "bg-white text-ink-900 shadow-soft" : "text-ink-500")}>
          <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} className="sr-only" />
          {o.label}
        </label>
      ))}
    </div>
  );
}

/** Any airport by code. Typing a city lists the matching ones. */
function AirportInput({ name, value, defaultValue, onChange }: { name: string; value?: string; defaultValue?: string; onChange?: (v: string) => void }) {
  const [text, setText] = useState(value ?? defaultValue ?? "");
  const { find, search, load } = useAirports([text.length === 3 ? text : ""]);
  const listId = useId();
  const chosen = find(text);
  return (
    <>
      <Input
        name={name}
        list={listId}
        value={text}
        onFocus={load}
        onChange={(e) => {
          const v = e.target.value;
          // A code goes in as capitals; anything longer is a city being typed.
          const next = v.length <= 3 ? v.toUpperCase() : v;
          setText(next);
          onChange?.(next);
        }}
        placeholder="Any airport"
        autoComplete="off"
      />
      <datalist id={listId}>
        {search(text, 12).map((a) => (
          <option key={a.code} value={a.code}>
            {`${a.city}, ${a.country} · ${a.name}`}
          </option>
        ))}
      </datalist>
      <p className="mt-1 truncate text-xs text-ink-500">{chosen ? `${chosen.city}, ${chosen.country}` : text ? "Pick an airport from the list" : "Type a city or a code"}</p>
    </>
  );
}

export interface RuleInitial {
  id?: string;
  name: string;
  product: string;
  channel: string;
  companyId: string;
  airline: string;
  origin: string;
  destination: string;
  cabin: string;
  domestic: "ANY" | "DOMESTIC" | "INTERNATIONAL";
  city: string;
  minStars: string;
  markupType: "PERCENT" | "FLAT";
  value: string;
  minAmount: string;
  maxAmount: string;
  priority: string;
  active: boolean;
}

export function RuleForm({ initial, companies }: { initial: RuleInitial; companies: { id: string; name: string }[] }) {
  const [state, action] = useActionState<FormState, FormData>(saveRuleAction, null);
  const adminHref = useAdminHref();
  const [v, setV] = useState(initial);
  const set = <K extends keyof RuleInitial>(k: K, val: RuleInitial[K]) => setV((x) => ({ ...x, [k]: val }));
  const err = (k: string) => state?.errors?.[k];
  const value = Number(v.value) || 0;
  const sample = v.product === "FLIGHT" ? 6500 : v.product === "HOTEL" ? 9000 : v.product === "CAB" ? 1800 : 900;
  let m = v.markupType === "FLAT" ? value : (sample * value) / 100;
  if (v.minAmount) m = Math.max(m, Number(v.minAmount));
  if (v.maxAmount) m = Math.min(m, Number(v.maxAmount));
  const scope = [
    v.companyId ? companies.find((c) => c.id === v.companyId)?.name : v.channel === "ALL" ? "everyone" : v.channel === "B2C" ? "B2C customers" : "corporate customers",
    v.product === "FLIGHT" && v.airline ? AIRLINES.find((a) => a.code === v.airline)?.name : null,
    v.product === "FLIGHT" && (v.origin || v.destination) ? `${v.origin || "any"} → ${v.destination || "any"}` : null,
    v.product === "FLIGHT" && v.cabin ? CABINS.find((c) => c.value === v.cabin)?.label : null,
    v.product === "FLIGHT" && v.domestic !== "ANY" ? v.domestic.toLowerCase() : null,
    v.product !== "FLIGHT" && v.city ? CITIES.find((c) => c.code === v.city)?.name ?? v.city : null,
    v.product === "HOTEL" && v.minStars ? `${v.minStars}★ and above` : null,
  ].filter(Boolean);

  return (
    <form action={action} className="grid gap-6 xl:grid-cols-[1fr_360px]" noValidate>
      {initial.id && <input type="hidden" name="id" value={initial.id} />}
      <div className="space-y-5">
        {state?.message && !state.ok && <Alert tone="error">{state.message}</Alert>}
        <section className="rounded-2xl border border-ink-100 bg-white p-5 shadow-soft">
          <h2 className="mb-4 text-[15px] font-bold text-ink-900">Rule</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name" error={err("name")} className="sm:col-span-2">
              <Input name="name" value={v.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Goa hotels peak season" aria-invalid={!!err("name")} />
            </Field>
            <Field label="Product">
              <Select name="product" value={v.product} onChange={(e) => set("product", e.target.value)}>
                {Object.entries(PRODUCT_LABEL).map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Channel" hint={v.companyId ? "Company rules apply to corporate bookings" : undefined}>
              <Select name="channel" value={v.companyId ? "CORPORATE" : v.channel} disabled={!!v.companyId} onChange={(e) => set("channel", e.target.value)}>
                <option value="ALL">All channels</option>
                <option value="B2C">B2C only</option>
                <option value="CORPORATE">Corporate only</option>
              </Select>
              {v.companyId && <input type="hidden" name="channel" value="CORPORATE" />}
            </Field>
            <Field label="Company" className="sm:col-span-2" hint="Pick a company to give it its own negotiated margin.">
              <Select name="companyId" value={v.companyId} onChange={(e) => set("companyId", e.target.value)}>
                <option value="">Any company</option>
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        </section>

        <section className="rounded-2xl border border-ink-100 bg-white p-5 shadow-soft">
          <h2 className="text-[15px] font-bold text-ink-900">Applies when…</h2>
          <p className="mb-4 mt-0.5 text-xs text-ink-500">Leave a field on “Any” to match everything. Each field you set makes the rule more specific.</p>
          {v.product === "FLIGHT" ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Airline">
                <Select name="airline" value={v.airline} onChange={(e) => set("airline", e.target.value)}>
                  <option value="">Any airline</option>
                  {AIRLINES.map((a) => (
                    <option key={a.code} value={a.code}>
                      {a.name} ({a.code})
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Cabin">
                <Select name="cabin" value={v.cabin} onChange={(e) => set("cabin", e.target.value)}>
                  <option value="">Any cabin</option>
                  {CABINS.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Origin" error={err("origin")}>
                <AirportInput name="origin" value={v.origin} onChange={(x) => set("origin", x)} />
              </Field>
              <Field label="Destination" error={err("destination")}>
                <AirportInput name="destination" value={v.destination} onChange={(x) => set("destination", x)} />
              </Field>
              <Field label="Route type" className="sm:col-span-2">
                <Segmented
                  name="domestic"
                  value={v.domestic}
                  onChange={(x) => set("domestic", x)}
                  options={[
                    { value: "ANY", label: "Any" },
                    { value: "DOMESTIC", label: "Domestic" },
                    { value: "INTERNATIONAL", label: "International" },
                  ]}
                />
              </Field>
            </div>
          ) : v.product === "INSURANCE" ? (
            <p className="rounded-xl bg-ink-50 px-4 py-3 text-sm text-ink-600">Insurance rules match by channel and company only.</p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={v.product === "CAB" ? "Pickup city" : "City"}>
                <Select name="city" value={v.city} onChange={(e) => set("city", e.target.value)}>
                  <option value="">Any city</option>
                  {CITIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </Field>
              {v.product === "HOTEL" && (
                <Field label="Minimum stars">
                  <Select name="minStars" value={v.minStars} onChange={(e) => set("minStars", e.target.value)}>
                    <option value="">Any rating</option>
                    {[3, 4, 5].map((n) => (
                      <option key={n} value={n}>
                        {n}★ and above
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
            </div>
          )}
          {v.product !== "FLIGHT" && <input type="hidden" name="domestic" value="ANY" />}
        </section>

        <section className="rounded-2xl border border-ink-100 bg-white p-5 shadow-soft">
          <h2 className="mb-4 text-[15px] font-bold text-ink-900">Markup</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Type">
              <Segmented
                name="markupType"
                value={v.markupType}
                onChange={(x) => set("markupType", x)}
                options={[
                  { value: "PERCENT", label: "Percent %" },
                  { value: "FLAT", label: "Flat ₹" },
                ]}
              />
            </Field>
            <Field label={v.markupType === "PERCENT" ? "Markup %" : "Markup ₹ per booking"} error={err("value")}>
              <Input name="value" inputMode="decimal" value={v.value} onChange={(e) => set("value", e.target.value)} placeholder={v.markupType === "PERCENT" ? "3" : "149"} aria-invalid={!!err("value")} />
            </Field>
            <Field label="Priority" error={err("priority")} hint="Breaks ties between equally specific rules">
              <Input name="priority" inputMode="numeric" value={v.priority} onChange={(e) => set("priority", e.target.value)} placeholder="0" />
            </Field>
            <Field label="Minimum ₹ per booking" error={err("minAmount")} hint="Floor">
              <Input name="minAmount" inputMode="decimal" value={v.minAmount} onChange={(e) => set("minAmount", e.target.value)} placeholder="No floor" />
            </Field>
            <Field label="Maximum ₹ per booking" error={err("maxAmount")} hint="Cap">
              <Input name="maxAmount" inputMode="decimal" value={v.maxAmount} onChange={(e) => set("maxAmount", e.target.value)} placeholder="No cap" />
            </Field>
            <Field label="Status">
              <label className="flex h-11 cursor-pointer items-center gap-3 rounded-xl border border-ink-200 px-3.5 text-sm font-medium text-ink-700">
                <input type="checkbox" name="active" checked={v.active} onChange={(e) => set("active", e.target.checked)} className="h-4.5 w-4.5 accent-brand-600" />
                Active
              </label>
            </Field>
          </div>
        </section>
      </div>

      <aside className="xl:sticky xl:top-24 xl:self-start">
        <div className="rounded-2xl border border-ink-100 bg-white p-5 shadow-soft">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-ink-500">Summary</p>
          <p className="mt-3 text-sm leading-relaxed text-ink-700">
            Adds{" "}
            <span className="font-bold text-ink-900">
              {v.markupType === "PERCENT" ? `${value || 0}%` : inr(value)}
              {v.minAmount ? ` (min ${inr(Number(v.minAmount))})` : ""}
              {v.maxAmount ? ` (max ${inr(Number(v.maxAmount))})` : ""}
            </span>{" "}
            to <span className="font-semibold">{PRODUCT_LABEL[v.product]?.toLowerCase()}</span> for {scope.join(" · ")}.
          </p>
          <div className="mt-4 rounded-xl bg-ink-50 p-4 text-sm">
            <p className="text-xs text-ink-500">Example on a {inr(sample)} net fare</p>
            <div className="mt-2 flex justify-between">
              <span className="text-ink-600">Markup</span>
              <span className="font-semibold tabular">{inr(m)}</span>
            </div>
            <div className="mt-1 flex justify-between">
              <span className="text-ink-600">Sell price (before fee & GST)</span>
              <span className="font-bold text-ink-900 tabular">{inr(sample + m)}</span>
            </div>
          </div>
          <SubmitButton className="mt-5 w-full" pendingText="Saving…">
            {initial.id ? "Save rule" : "Create rule"}
          </SubmitButton>
          <Link href={adminHref("/admin/markups")} className="mt-2 block py-2 text-center text-sm font-semibold text-ink-500 hover:text-ink-800">
            Cancel
          </Link>
        </div>
      </aside>
    </form>
  );
}

/* ---------------- Test a price ---------------- */

export function PriceTester({ companies }: { companies: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState<TestResult, FormData>(testPriceAction, null);
  const adminHref = useAdminHref();
  const [product, setProduct] = useState("FLIGHT");
  const [channel, setChannel] = useState("B2C");
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
      <form action={action} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <Field label="Product">
          <Select name="product" value={product} onChange={(e) => setProduct(e.target.value)}>
            {Object.entries(PRODUCT_LABEL).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Channel">
          <Select name="channel" value={channel} onChange={(e) => setChannel(e.target.value)}>
            <option value="B2C">B2C customer</option>
            <option value="CORPORATE">Corporate</option>
          </Select>
        </Field>
        {channel === "CORPORATE" && (
          <Field label="Company">
            <Select name="companyId" defaultValue="">
              <option value="">No specific company</option>
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {product === "FLIGHT" && (
          <>
            <Field label="Airline">
              <Select name="airline" defaultValue="6E">
                {AIRLINES.map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="From">
              <AirportInput name="origin" defaultValue="DEL" />
            </Field>
            <Field label="To">
              <AirportInput name="destination" defaultValue="BOM" />
            </Field>
            <Field label="Cabin">
              <Select name="cabin" defaultValue="ECONOMY">
                {CABINS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </Select>
            </Field>
          </>
        )}
        {(product === "HOTEL" || product === "CAB") && (
          <Field label={product === "CAB" ? "Pickup city" : "City"}>
            <Select name="city" defaultValue="GOA">
              {CITIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {product === "HOTEL" && (
          <Field label="Hotel stars">
            <Select name="stars" defaultValue="4">
              {[2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n}★
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label="Supplier net price ₹">
          <Input name="net" inputMode="decimal" defaultValue="6500" required />
        </Field>
        <div className="flex items-end sm:col-span-2 xl:col-span-1">
          <SubmitButton variant="secondary" className="w-full" pendingText="Calculating…">
            <Calculator className="h-4 w-4" /> Calculate
          </SubmitButton>
        </div>
      </form>

      <div className={cn("rounded-2xl border p-5 transition", state?.ok ? "border-brand-100 bg-brand-50/50" : "border-dashed border-ink-200 bg-ink-50/50", pending && "opacity-60")} aria-live="polite">
        {!state ? (
          <div className="flex h-full flex-col items-center justify-center py-6 text-center text-sm text-ink-500">
            <Calculator className="mb-2 h-6 w-6 text-ink-300" />
            Pick a scenario and calculate to see which rule wins and what the customer pays.
          </div>
        ) : !state.ok ? (
          <Alert tone="error">{state.message}</Alert>
        ) : (
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-ink-500">Winning rule</p>
            {state.rule ? (
              <Link href={adminHref(`/admin/markups/${state.rule.id}`)} className="mt-1 flex items-start gap-2 font-bold text-brand-700 hover:underline">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> {state.rule.name}
              </Link>
            ) : (
              <p className="mt-1 flex items-start gap-2 font-semibold text-amber-700">
                <Info className="mt-0.5 h-4 w-4 shrink-0" /> No rule matches — sold at net
              </p>
            )}
            <p className="mt-1 text-xs text-ink-500">
              {state.candidates} active rule{state.candidates === 1 ? "" : "s"} matched{state.rule ? `; this one is the most specific${state.candidates > 1 ? " (or highest priority)" : ""}.` : "."}
            </p>
            <dl className="mt-4 space-y-1.5 text-sm">
              <div className="flex justify-between">
                <dt className="text-ink-600">Net fare</dt>
                <dd className="tabular">{inr2(state.net)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ink-600">
                  Markup {state.rule ? `(${state.rule.type === "PERCENT" ? `${state.rule.value}%` : inr(state.rule.value)})` : ""}
                </dt>
                <dd className="tabular">{inr2(state.markup)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ink-600">Convenience fee</dt>
                <dd className="tabular">{inr2(state.fee)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ink-600">GST on fee & markup</dt>
                <dd className="tabular">{inr2(state.gst)}</dd>
              </div>
              <div className="flex justify-between border-t border-brand-100 pt-2 text-base">
                <dt className="font-bold text-ink-900">Customer pays</dt>
                <dd className="font-extrabold text-ink-900 tabular">{inr(state.total)}</dd>
              </div>
              <div className="flex justify-between text-emerald-700">
                <dt className="font-semibold">Your margin</dt>
                <dd className="font-bold tabular">
                  {inr(state.margin)} · {((state.margin / state.total) * 100).toFixed(1)}%
                </dd>
              </div>
            </dl>
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------------- Fees & GST ---------------- */

export function FeesForm({ values }: { values: Record<string, string> }) {
  const [state, action] = useActionState<FormState, FormData>(saveFeesAction, null);
  useEffect(() => {
    if (state?.ok) toast(state.message ?? "Saved");
  }, [state]);
  const b2c = FEE_KEYS.filter((f) => f.channel === "B2C");
  const corp = FEE_KEYS.filter((f) => f.channel === "CORPORATE");
  const box = (key: string, label: string) => (
    <Field key={key} label={label} error={state?.errors?.[key]}>
      <div className="relative">
        <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-ink-400">₹</span>
        <Input name={key} inputMode="numeric" defaultValue={values[key] ?? ""} className="pl-8 tabular" aria-label={`${label} fee`} />
      </div>
    </Field>
  );
  return (
    <form action={action}>
      {state && !state.ok && <Alert tone="error" className="mb-4">{state.message}</Alert>}
      <p className="mb-2 text-sm font-semibold text-ink-800">B2C convenience fee per booking</p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{b2c.map((f) => box(f.key, f.label))}</div>
      <p className="mb-2 mt-5 text-sm font-semibold text-ink-800">Corporate convenience fee per booking</p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {corp.map((f) => box(f.key, f.label))}
        <p className="col-span-2 self-end pb-3 text-xs text-ink-500">Cabs & insurance for corporates use the B2C fee.</p>
      </div>
      <p className="mb-2 mt-5 text-sm font-semibold text-ink-800">MaxTravel cancellation fee per booking</p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {box("fee.cancellation", "Cancellation")}
        <p className="col-span-2 self-end pb-3 text-xs text-ink-500">Kept on top of the airline, hotel or operator charges. 0 keeps only their charges and the booking fee.</p>
      </div>
      <div className="mt-5 flex flex-wrap items-end justify-between gap-4 border-t border-ink-100 pt-5">
        <Field label="GST rate on fee & markup" error={state?.errors?.["gst.rate"]} className="w-60">
          <div className="relative">
            <Input name="gst.rate" inputMode="decimal" defaultValue={values["gst.rate"] ?? "18"} className="pr-8 tabular" />
            <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-sm text-ink-400">%</span>
          </div>
        </Field>
        <SubmitButton pendingText="Saving…">Save fees & GST</SubmitButton>
      </div>
    </form>
  );
}
