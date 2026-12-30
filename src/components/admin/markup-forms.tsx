"use client";
import { startTransition, useActionState, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { Alert, Button, Field, Input, Select, Spinner } from "@/components/ui";
import { cn } from "@/lib/format";
import { useAirports } from "@/components/search/use-airports";
import { AIRLINES, CITIES } from "@/lib/providers/mock/data";
import { CABINS, FEE_KEYS, PRODUCTS, PRODUCT_LABEL, PRODUCT_SINGULAR } from "@/lib/admin/constants";
import { saveFeesAction, saveRuleAction, testPriceAction, type FormState, type TestResult } from "@/lib/admin/actions/markups";
import { useAdminHref } from "./admin-path";
import { toast } from "./client";
import { SaveBar } from "./sections";
import { ProductIcon } from "./ui";

const inr = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");
const SAMPLE: Record<string, number> = { FLIGHT: 6500, HOTEL: 9000, CAB: 1800, INSURANCE: 900 };
const num = (v: string) => Number(v.replace(/[,₹%\s]/g, "")) || 0;

/** Runs a form's action without React clearing the fields afterwards, which would lose what was typed or picked. */
const submitWith = (action: (fd: FormData) => void) => (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  const fd = new FormData(e.currentTarget);
  startTransition(() => action(fd));
};

function Affix({ before, after, children }: { before?: string; after?: string; children: ReactNode }) {
  return (
    <div className="relative">
      {before && <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-ink-500">{before}</span>}
      {children}
      {after && <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-sm text-ink-500">{after}</span>}
    </div>
  );
}

function Line({ label, value, strong, className }: { label: ReactNode; value: string; strong?: boolean; className?: string }) {
  return (
    <div className={cn("flex items-baseline justify-between gap-3", className)}>
      <dt className={strong ? "font-bold text-ink-900" : "text-ink-600"}>{label}</dt>
      <dd className={cn("tabular", strong && "text-base font-extrabold text-ink-900")}>{value}</dd>
    </div>
  );
}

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
  channel: "ALL" | "B2C" | "CORPORATE";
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

/** A name for a rule nobody named: "Hotels in Goa, 4★ and above". */
function suggestName(v: RuleInitial, company?: string) {
  const parts = [
    v.product === "FLIGHT" && v.domestic !== "ANY" ? (v.domestic === "DOMESTIC" ? "Domestic flights" : "International flights") : PRODUCT_LABEL[v.product],
    v.product === "FLIGHT" && v.airline ? AIRLINES.find((a) => a.code === v.airline)?.name : "",
    v.product === "FLIGHT" && (v.origin || v.destination) ? `${v.origin || "any"} to ${v.destination || "any"}` : "",
    v.product === "FLIGHT" && v.cabin ? CABINS.find((c) => c.value === v.cabin)?.label : "",
    (v.product === "HOTEL" || v.product === "CAB") && v.city ? CITIES.find((c) => c.code === v.city)?.name : "",
    v.product === "HOTEL" && v.minStars ? (v.minStars === "5" ? "5★" : `${v.minStars}★ and above`) : "",
    company ?? (v.channel === "B2C" ? "customers" : v.channel === "CORPORATE" ? "companies" : ""),
  ].filter(Boolean);
  return parts.join(", ").slice(0, 80);
}

function Step({ title, sub, children }: { title: string; sub?: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-ink-100 bg-white p-5 shadow-soft">
      <h2 className="text-[15px] font-bold text-ink-900">{title}</h2>
      {sub && <p className="mt-0.5 text-xs text-ink-500">{sub}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

export function RuleForm({ initial, companies }: { initial: RuleInitial; companies: { id: string; name: string }[] }) {
  const [state, action, saving] = useActionState<FormState, FormData>(saveRuleAction, null);
  const adminHref = useAdminHref();
  const [v, setV] = useState(initial);
  const [sample, setSample] = useState("");
  const set = <K extends keyof RuleInitial>(k: K, val: RuleInitial[K]) => setV((x) => ({ ...x, [k]: val }));
  const err = (k: string) => state?.errors?.[k];
  const company = v.channel === "CORPORATE" ? companies.find((c) => c.id === v.companyId)?.name : undefined;
  const name = suggestName(v, company);
  const net = sample.trim() ? num(sample) : SAMPLE[v.product];
  let m = v.markupType === "FLAT" ? num(v.value) : (net * num(v.value)) / 100;
  if (v.minAmount) m = Math.max(m, num(v.minAmount));
  if (v.maxAmount) m = Math.min(m, num(v.maxAmount));
  m = Math.round(m);

  return (
    <form onSubmit={submitWith(action)} className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]" noValidate>
      {initial.id && <input type="hidden" name="id" value={initial.id} />}
      <div className="space-y-5">
        {state?.message && !state.ok && <Alert tone="error">{state.message}</Alert>}

        <Step title="What is it for?">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" role="radiogroup" aria-label="Product">
            {PRODUCTS.map((p) => (
              <label key={p} className={cn("flex cursor-pointer items-center gap-2.5 rounded-xl border p-3 text-sm font-semibold transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-500", v.product === p ? "border-brand-500 bg-brand-50/50 text-ink-900 ring-1 ring-brand-500" : "border-ink-200 text-ink-600 hover:border-ink-300")}>
                <input type="radio" name="product" value={p} checked={v.product === p} onChange={() => set("product", p)} className="sr-only" />
                <ProductIcon product={p} size="sm" /> {PRODUCT_LABEL[p]}
              </label>
            ))}
          </div>
        </Step>

        <Step title="Who does it apply to?">
          <Segmented
            name="channel"
            value={v.channel}
            onChange={(x) => set("channel", x)}
            options={[
              { value: "ALL", label: "Everyone" },
              { value: "B2C", label: "Customers" },
              { value: "CORPORATE", label: "Companies" },
            ]}
          />
          {v.channel === "CORPORATE" && (
            <Field label="Company" className="mt-4" hint="Pick one to give it its own markup.">
              <Select name="companyId" value={v.companyId} onChange={(e) => set("companyId", e.target.value)}>
                <option value="">All companies</option>
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </Step>

        {v.product !== "INSURANCE" && (
          <Step title={`Which ${PRODUCT_LABEL[v.product].toLowerCase()}?`} sub="Leave everything on “Any” to cover all of them. A rule with more detail is used before a general one.">
            {v.product === "FLIGHT" ? (
              <div className="grid gap-4 sm:grid-cols-2">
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
                <Field label="From" error={err("origin")}>
                  <AirportInput name="origin" value={v.origin} onChange={(x) => set("origin", x)} />
                </Field>
                <Field label="To" error={err("destination")}>
                  <AirportInput name="destination" value={v.destination} onChange={(x) => set("destination", x)} />
                </Field>
              </div>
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
                  <Field label="Hotel rating">
                    <Select name="minStars" value={v.minStars} onChange={(e) => set("minStars", e.target.value)}>
                      <option value="">Any rating</option>
                      {[...new Set(["3", "4", "5", v.minStars])].filter(Boolean).sort().map((n) => (
                        <option key={n} value={n}>
                          {n === "5" ? "5★" : `${n}★ and above`}
                        </option>
                      ))}
                    </Select>
                  </Field>
                )}
              </div>
            )}
          </Step>
        )}

        <Step title="How much do you add?">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Kind of markup">
              <Segmented
                name="markupType"
                value={v.markupType}
                onChange={(x) => set("markupType", x)}
                options={[
                  { value: "PERCENT", label: "Percent" },
                  { value: "FLAT", label: "Fixed amount" },
                ]}
              />
            </Field>
            <Field label={v.markupType === "PERCENT" ? "Percent of the supplier's price" : "Amount per booking"} error={err("value")}>
              <Affix before={v.markupType === "FLAT" ? "₹" : undefined} after={v.markupType === "PERCENT" ? "%" : undefined}>
                <Input name="value" inputMode="decimal" value={v.value} onChange={(e) => set("value", e.target.value)} placeholder={v.markupType === "PERCENT" ? "3" : "149"} aria-invalid={!!err("value")} className={v.markupType === "FLAT" ? "pl-8" : "pr-9"} />
              </Affix>
            </Field>
            <Field label="At least" error={err("minAmount")} hint="Per booking, for very cheap ones. Optional.">
              <Affix before="₹">
                <Input name="minAmount" inputMode="decimal" value={v.minAmount} onChange={(e) => set("minAmount", e.target.value)} placeholder="No minimum" className="pl-8" />
              </Affix>
            </Field>
            <Field label="At most" error={err("maxAmount")} hint="Per booking, for very expensive ones. Optional.">
              <Affix before="₹">
                <Input name="maxAmount" inputMode="decimal" value={v.maxAmount} onChange={(e) => set("maxAmount", e.target.value)} placeholder="No maximum" className="pl-8" />
              </Affix>
            </Field>
          </div>
        </Step>

        <Step title="Name and order">
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_160px]">
            <Field label="Name" error={err("name")} hint="Only staff see it. Leave it empty to use the suggestion.">
              <Input value={v.name} onChange={(e) => set("name", e.target.value)} placeholder={name} aria-invalid={!!err("name")} aria-label="Name" />
              <input type="hidden" name="name" value={v.name.trim() || name} />
            </Field>
            <Field label="Priority" error={err("priority")} hint="Higher goes first when two rules are equally detailed.">
              <Input name="priority" inputMode="numeric" value={v.priority} onChange={(e) => set("priority", e.target.value)} placeholder="0" />
            </Field>
          </div>
        </Step>
      </div>

      <aside className="rounded-2xl border border-ink-100 bg-white p-5 shadow-soft xl:sticky xl:top-24">
        <h2 className="text-[15px] font-bold text-ink-900">Example</h2>
        <Field label="Supplier's price" className="mt-3">
          <Affix before="₹">
            <Input inputMode="decimal" value={sample} onChange={(e) => setSample(e.target.value)} placeholder={String(SAMPLE[v.product])} className="pl-8 tabular" aria-label="Supplier's price for the example" />
          </Affix>
        </Field>
        <dl className="mt-4 space-y-2 text-sm">
          <Line label="Your markup" value={inr(m)} />
          <Line label="Price with markup" value={inr(net + m)} strong className="border-t border-ink-100 pt-2" />
        </dl>
        <p className="mt-1 text-xs text-ink-500">Before the booking fee and GST.</p>
        <label className="mt-5 flex cursor-pointer items-center gap-3 border-t border-ink-100 pt-4 text-sm font-medium text-ink-800">
          <input type="checkbox" name="active" checked={v.active} onChange={(e) => set("active", e.target.checked)} className="h-4.5 w-4.5 accent-brand-600" />
          Use this rule now
        </label>
        <Button type="submit" className="mt-4 w-full" disabled={saving} aria-busy={saving}>
          {saving && <Spinner className="h-4 w-4" />}
          {initial.id ? "Save rule" : "Create rule"}
        </Button>
        <Link href={adminHref(`/admin/markups?product=${initial.product}`)} className="mt-2 block py-2 text-center text-sm font-semibold text-ink-500 hover:text-ink-800">
          Cancel
        </Link>
      </aside>
    </form>
  );
}

/* ---------------- Check a price ---------------- */

export function PriceTester({ product, companies, stamp }: { product: string; companies: { id: string; name: string }[]; /** Changes when the rules or fees do, to work the price out again. */ stamp: string }) {
  const adminHref = useAdminHref();
  const form = useRef<HTMLFormElement>(null);
  const run = useRef(0);
  const [channel, setChannel] = useState<"B2C" | "CORPORATE">("B2C");
  const [edits, setEdits] = useState(0);
  const [res, setRes] = useState<TestResult>(null);
  const [busy, setBusy] = useState(true);

  // Answers as you type. Only the newest question counts, so a slow older answer can't replace it.
  useEffect(() => {
    const id = ++run.current;
    setBusy(true);
    const t = setTimeout(async () => {
      if (!form.current) return;
      const r = await testPriceAction(null, new FormData(form.current)).catch(() => ({ ok: false as const, message: "Couldn't work out the price. Check your connection and try again." }));
      if (id !== run.current) return;
      setRes(r);
      setBusy(false);
    }, 350);
    return () => clearTimeout(t);
  }, [edits, channel, stamp]);

  const again = () => setEdits((n) => n + 1);
  return (
    <div>
      <form ref={form} onChange={again} onSubmit={(e) => { e.preventDefault(); again(); }} className="grid grid-cols-2 gap-3">
        <input type="hidden" name="product" value={product} />
        <Field label="Supplier's price" className="col-span-2">
          <Affix before="₹">
            <Input name="net" inputMode="decimal" defaultValue={SAMPLE[product]} className="pl-8 tabular" aria-label="Supplier's price" />
          </Affix>
        </Field>
        <Field label="Sold to" className="col-span-2">
          <Segmented name="channel" value={channel} onChange={setChannel} options={[{ value: "B2C", label: "Customer" }, { value: "CORPORATE", label: "Company" }]} />
        </Field>
        {channel === "CORPORATE" && (
          <Field label="Company" className="col-span-2">
            <Select name="companyId" defaultValue="" aria-label="Company">
              <option value="">Any company</option>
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
            <Field label="From">
              <AirportInput name="origin" defaultValue="DEL" onChange={again} />
            </Field>
            <Field label="To">
              <AirportInput name="destination" defaultValue="BOM" onChange={again} />
            </Field>
            <Field label="Airline">
              <Select name="airline" defaultValue="6E" aria-label="Airline">
                {AIRLINES.map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Cabin">
              <Select name="cabin" defaultValue="ECONOMY" aria-label="Cabin">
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
          <Field label={product === "CAB" ? "Pickup city" : "City"} className={product === "CAB" ? "col-span-2" : undefined}>
            <Select name="city" defaultValue="GOA" aria-label="City">
              {CITIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {product === "HOTEL" && (
          <Field label="Rating">
            <Select name="stars" defaultValue="4" aria-label="Hotel rating">
              {[2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n}★
                </option>
              ))}
            </Select>
          </Field>
        )}
      </form>

      <div className={cn("mt-4 min-h-52 border-t border-ink-100 pt-4 text-sm transition-opacity", busy && "opacity-50")} aria-live="polite" aria-busy={busy}>
        {!res ? (
          <p className="text-ink-500">Working out the price…</p>
        ) : !res.ok ? (
          <Alert tone="warning">{res.message}</Alert>
        ) : (
          <>
            <p className="text-xs text-ink-500">Rule used</p>
            {res.rule ? (
              <Link href={adminHref(`/admin/markups/${res.rule.id}`)} className="font-semibold text-brand-700 hover:underline">
                {res.rule.name}
              </Link>
            ) : (
              <p className="font-semibold text-amber-800">None, so no markup is added</p>
            )}
            <dl className="mt-3 space-y-1.5">
              <Line label="Supplier's price" value={inr(res.net)} />
              <Line label="Your markup" value={inr(res.markup)} />
              <Line label="Booking fee" value={inr(res.fee)} />
              <Line label="GST on markup and fee" value={inr(res.gst)} />
              <Line label={channel === "CORPORATE" ? "Company pays" : "Customer pays"} value={inr(res.total)} strong className="border-t border-ink-100 pt-2" />
            </dl>
            <p className="mt-3 rounded-xl bg-emerald-50 px-3 py-2.5 font-semibold text-emerald-800">
              You earn {inr(res.margin)}, {((res.margin / res.total) * 100).toFixed(1)}% of what they pay
            </p>
            <p className="mt-2 text-xs text-ink-500">Search results show {inr(res.searchPrice)}. The booking fee and its GST are added at checkout.</p>
          </>
        )}
      </div>
    </div>
  );
}

/* ---------------- Fees & GST ---------------- */

const FEE_FIELDS = [...FEE_KEYS.map((f) => f.key as string), "gst.rate"];

export function FeesForm({ values }: { values: Record<string, string> }) {
  const [state, action, saving] = useActionState<FormState, FormData>(saveFeesAction, null);
  const stored = JSON.stringify(FEE_FIELDS.map((k) => values[k] ?? ""));
  const fromStored = () => Object.fromEntries(FEE_FIELDS.map((k) => [k, values[k] ?? ""]));
  const [v, setV] = useState<Record<string, string>>(fromStored);
  const [seen, setSeen] = useState(stored);
  if (seen !== stored) {
    setSeen(stored);
    setV(fromStored());
  }
  useEffect(() => {
    if (state?.ok) toast(state.message ?? "Saved");
  }, [state]);
  const dirty = FEE_FIELDS.some((k) => v[k] !== (values[k] ?? ""));
  const has = (k: string) => FEE_FIELDS.includes(k);
  const box = (key: string, label: string) => (
    <>
      <Affix before={key === "gst.rate" ? undefined : "₹"} after={key === "gst.rate" ? "%" : undefined}>
        <Input name={key} inputMode="decimal" value={v[key]} onChange={(e) => setV((x) => ({ ...x, [key]: e.target.value }))} className={cn("tabular", key === "gst.rate" ? "pr-9" : "pl-8", state?.errors?.[key] && "border-rose-400")} aria-label={label} aria-invalid={!!state?.errors?.[key]} />
      </Affix>
      {state?.errors?.[key] && <p className="mt-1 text-xs font-medium text-rose-600">{state.errors[key]}</p>}
    </>
  );
  return (
    <form onSubmit={submitWith(action)} className="max-w-3xl space-y-5" noValidate>
      {state && !state.ok && <Alert tone="error">{state.message}</Alert>}
      <section className="rounded-2xl border border-ink-100 bg-white p-5 shadow-soft">
        <h2 className="text-[15px] font-bold text-ink-900">Booking fee</h2>
        <p className="mt-0.5 text-xs text-ink-500">Charged once per booking and shown at checkout, on top of your markup. Enter 0 for no fee.</p>
        <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-[minmax(0,1fr)_170px_170px] sm:items-center sm:gap-y-3">
          <span className="hidden sm:block" />
          <span className="text-xs font-semibold text-ink-500">Customers</span>
          <span className="text-xs font-semibold text-ink-500">Companies</span>
          {PRODUCTS.map((p) => (
            <div key={p} className="contents">
              <span className="col-span-2 -mb-2 flex items-center gap-2.5 text-sm font-semibold text-ink-900 sm:col-span-1 sm:mb-0">
                <ProductIcon product={p} size="sm" /> {PRODUCT_LABEL[p]}
              </span>
              <div>{box(`fee.${p}`, `${PRODUCT_SINGULAR[p]} booking fee for customers`)}</div>
              <div>{has(`fee.corporate.${p}`) ? box(`fee.corporate.${p}`, `${PRODUCT_SINGULAR[p]} booking fee for companies`) : <p className="flex h-11 items-center text-sm text-ink-500">Same as customers</p>}</div>
            </div>
          ))}
        </div>
      </section>
      <div className="grid gap-5 sm:grid-cols-2">
        <section className="rounded-2xl border border-ink-100 bg-white p-5 shadow-soft">
          <h2 className="text-[15px] font-bold text-ink-900">Cancellation fee</h2>
          <p className="mb-4 mt-0.5 text-xs text-ink-500">Kept from the refund per booking, on top of the airline, hotel or operator charges. With 0, only their charges and the booking fee are kept.</p>
          {box("fee.cancellation", "Cancellation fee")}
        </section>
        <section className="rounded-2xl border border-ink-100 bg-white p-5 shadow-soft">
          <h2 className="text-[15px] font-bold text-ink-900">GST rate</h2>
          <p className="mb-4 mt-0.5 text-xs text-ink-500">Added to your markup and booking fee, not to the supplier&apos;s price. Check with your accountant before changing it.</p>
          {box("gst.rate", "GST rate")}
        </section>
      </div>
      <SaveBar dirty={dirty} saving={saving} label="Save fees & GST" onDiscard={() => setV(fromStored())} />
    </form>
  );
}
