"use client";
import { useActionState, useState } from "react";
import { BedDouble, Car, Plane, ShieldCheck, Sparkles, Tag } from "lucide-react";
import { Alert, Field, Input, Select, Textarea } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { cn } from "@/lib/format";
import { savePromoAction, type FormState } from "@/lib/admin/actions/promos";
import { PRODUCT_LABEL } from "@/lib/admin/constants";

export interface PromoInitial {
  id?: string;
  code: string;
  title: string;
  description: string;
  discountType: "PERCENT" | "FLAT";
  value: string;
  maxDiscount: string;
  minOrder: string;
  products: string[];
  channel: string;
  validFrom: string;
  validTo: string;
  usageLimit: string;
  perUserLimit: string;
  firstBookingOnly: boolean;
  showOnSite: boolean;
  active: boolean;
}

const ICON = { FLIGHT: Plane, HOTEL: BedDouble, CAB: Car, INSURANCE: ShieldCheck } as const;
const inr = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");

function Toggle({ name, label, hint, checked, onChange }: { name: string; label: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 rounded-xl border border-ink-100 p-3.5 hover:bg-ink-50/60">
      <span>
        <span className="block text-sm font-semibold text-ink-900">{label}</span>
        <span className="block text-xs text-ink-500">{hint}</span>
      </span>
      <input type="checkbox" name={name} checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span aria-hidden className={cn("relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition peer-focus-visible:ring-4 peer-focus-visible:ring-brand-500/25", checked ? "bg-brand-600" : "bg-ink-200")}>
        <span className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all", checked ? "left-[22px]" : "left-0.5")} />
      </span>
    </label>
  );
}

export function PromoForm({ initial }: { initial: PromoInitial }) {
  const [state, action] = useActionState<FormState, FormData>(savePromoAction, null);
  const [v, setV] = useState(initial);
  const set = <K extends keyof PromoInitial>(k: K, val: PromoInitial[K]) => setV((x) => ({ ...x, [k]: val }));
  const err = (k: string) => state?.errors?.[k];
  const value = Number(v.value) || 0;
  const headline = v.discountType === "PERCENT" ? `${value || "–"}% OFF` : `${value ? inr(value) : "₹–"} OFF`;
  const terms = [
    v.minOrder && Number(v.minOrder) > 0 ? `Min. booking ${inr(Number(v.minOrder))}` : null,
    v.discountType === "PERCENT" && v.maxDiscount ? `Up to ${inr(Number(v.maxDiscount))}` : null,
    v.firstBookingOnly ? "First booking only" : null,
    v.validTo ? `Valid till ${new Date(v.validTo + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}` : null,
  ].filter(Boolean);

  return (
    <form action={action} className="grid gap-6 xl:grid-cols-[1fr_380px]" noValidate>
      {initial.id && <input type="hidden" name="id" value={initial.id} />}
      <div className="space-y-5">
        {state?.message && !state.ok && <Alert tone="error">{state.message}</Alert>}

        <section className="rounded-2xl border border-ink-100 bg-white p-5 shadow-soft">
          <h2 className="mb-4 text-[15px] font-bold text-ink-900">Offer</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Code" error={err("code")} hint="Customers type this at checkout.">
              <Input name="code" value={v.code} onChange={(e) => set("code", e.target.value.toUpperCase().replace(/\s/g, ""))} placeholder="e.g. MONSOON15" className="font-mono uppercase tracking-wider" maxLength={20} aria-invalid={!!err("code")} />
            </Field>
            <Field label="Headline" error={err("title")}>
              <Input name="title" value={v.title} onChange={(e) => set("title", e.target.value)} placeholder="15% off hotels this monsoon" maxLength={80} aria-invalid={!!err("title")} />
            </Field>
            <Field label="Description" className="sm:col-span-2" error={err("description")}>
              <Textarea name="description" value={v.description} onChange={(e) => set("description", e.target.value)} placeholder="Short line shown under the headline" maxLength={240} className="min-h-20" />
            </Field>
          </div>
        </section>

        <section className="rounded-2xl border border-ink-100 bg-white p-5 shadow-soft">
          <h2 className="mb-4 text-[15px] font-bold text-ink-900">Discount</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Type">
              <div className="grid h-11 grid-cols-2 rounded-xl bg-ink-100 p-1" role="radiogroup" aria-label="Discount type">
                {(["PERCENT", "FLAT"] as const).map((t) => (
                  <label key={t} className={cn("grid cursor-pointer place-items-center rounded-lg text-sm font-semibold transition", v.discountType === t ? "bg-white text-ink-900 shadow-soft" : "text-ink-500")}>
                    <input type="radio" name="discountType" value={t} checked={v.discountType === t} onChange={() => set("discountType", t)} className="sr-only" />
                    {t === "PERCENT" ? "Percent %" : "Flat ₹"}
                  </label>
                ))}
              </div>
            </Field>
            <Field label={v.discountType === "PERCENT" ? "Discount %" : "Discount ₹"} error={err("value")}>
              <Input name="value" inputMode="decimal" value={v.value} onChange={(e) => set("value", e.target.value)} placeholder={v.discountType === "PERCENT" ? "12" : "500"} aria-invalid={!!err("value")} />
            </Field>
            <Field label="Max discount ₹" error={err("maxDiscount")} hint={v.discountType === "PERCENT" ? "Leave empty for no cap" : "Only for percent offers"}>
              <Input name="maxDiscount" inputMode="decimal" value={v.maxDiscount} disabled={v.discountType === "FLAT"} onChange={(e) => set("maxDiscount", e.target.value)} placeholder="1500" />
            </Field>
            <Field label="Minimum booking ₹" error={err("minOrder")}>
              <Input name="minOrder" inputMode="decimal" value={v.minOrder} onChange={(e) => set("minOrder", e.target.value)} placeholder="0" />
            </Field>
            <Field label="Total redemptions" error={err("usageLimit")} hint="Empty = unlimited">
              <Input name="usageLimit" inputMode="numeric" value={v.usageLimit} onChange={(e) => set("usageLimit", e.target.value)} placeholder="Unlimited" />
            </Field>
            <Field label="Uses per customer" error={err("perUserLimit")}>
              <Input name="perUserLimit" inputMode="numeric" value={v.perUserLimit} onChange={(e) => set("perUserLimit", e.target.value)} placeholder="1" />
            </Field>
          </div>
        </section>

        <section className="rounded-2xl border border-ink-100 bg-white p-5 shadow-soft">
          <h2 className="mb-4 text-[15px] font-bold text-ink-900">Where it applies</h2>
          <Field label="Products" error={err("products")}>
            <div className="flex flex-wrap gap-2">
              {(["FLIGHT", "HOTEL", "CAB", "INSURANCE"] as const).map((p) => {
                const on = v.products.includes(p);
                const Icon = ICON[p];
                return (
                  <label key={p} className={cn("inline-flex h-11 cursor-pointer items-center gap-2 rounded-full border px-4 text-sm font-semibold transition has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-brand-500/20", on ? "border-brand-300 bg-brand-50 text-brand-800" : "border-ink-200 text-ink-600 hover:border-ink-300")}>
                    <input type="checkbox" name="products" value={p} checked={on} onChange={(e) => set("products", e.target.checked ? [...v.products, p] : v.products.filter((x) => x !== p))} className="sr-only" />
                    <Icon className="h-4 w-4" /> {PRODUCT_LABEL[p]}
                  </label>
                );
              })}
            </div>
          </Field>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <Field label="Channel">
              <Select name="channel" value={v.channel} onChange={(e) => set("channel", e.target.value)}>
                <option value="ALL">Everyone</option>
                <option value="B2C">B2C only</option>
                <option value="CORPORATE">Corporate only</option>
              </Select>
            </Field>
            <Field label="Valid from" error={err("validFrom")}>
              <Input type="date" name="validFrom" value={v.validFrom} onChange={(e) => set("validFrom", e.target.value)} />
            </Field>
            <Field label="Valid to" error={err("validTo")} hint="Empty = no end date">
              <Input type="date" name="validTo" value={v.validTo} onChange={(e) => set("validTo", e.target.value)} />
            </Field>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <Toggle name="firstBookingOnly" label="First booking only" hint="New customers" checked={v.firstBookingOnly} onChange={(x) => set("firstBookingOnly", x)} />
            <Toggle name="showOnSite" label="Show at checkout" hint="Listed as an offer" checked={v.showOnSite} onChange={(x) => set("showOnSite", x)} />
            <Toggle name="active" label="Active" hint="Can be redeemed" checked={v.active} onChange={(x) => set("active", x)} />
          </div>
        </section>
      </div>

      <aside className="xl:sticky xl:top-24 xl:self-start">
        <div className="rounded-2xl border border-ink-100 bg-white p-5 shadow-soft">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-ink-500">Live preview</p>
          <p className="mt-1 text-xs text-ink-500">How the offer card looks to customers at checkout.</p>
          <div className="relative mt-4 overflow-hidden rounded-2xl bg-gradient-to-br from-brand-700 via-brand-600 to-brand-500 p-5 text-white shadow-glow">
            <div className="pointer-events-none absolute -right-8 -top-10 h-32 w-32 rounded-full bg-accent-400/30 blur-2xl" />
            <div className="flex items-start justify-between gap-3">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider">
                <Sparkles className="h-3 w-3" /> Offer
              </span>
              <span className="flex gap-1">
                {v.products.map((p) => {
                  const Icon = ICON[p as keyof typeof ICON];
                  return (
                    <span key={p} className="grid h-7 w-7 place-items-center rounded-lg bg-white/15" title={PRODUCT_LABEL[p]}>
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                  );
                })}
              </span>
            </div>
            <p className="mt-4 text-3xl font-extrabold tracking-tight">{headline}</p>
            <p className="mt-1 font-semibold">{v.title || "Your offer headline"}</p>
            {v.description && <p className="mt-1 text-sm text-white/75">{v.description}</p>}
            <div className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-dashed border-white/40 bg-white/10 px-3 py-2">
              <span className="flex items-center gap-2 font-mono text-sm font-bold tracking-widest">
                <Tag className="h-4 w-4 text-accent-200" /> {v.code || "CODE"}
              </span>
              <span className="rounded-lg bg-white px-2.5 py-1 text-xs font-bold text-brand-700">Apply</span>
            </div>
            {terms.length > 0 && <p className="mt-3 text-[11px] text-white/70">{terms.join(" · ")}</p>}
          </div>
          {!v.showOnSite && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">Hidden from checkout — customers can still redeem it if they know the code.</p>}
          {!v.active && <p className="mt-3 rounded-lg bg-ink-100 px-3 py-2 text-xs text-ink-600">Paused — the code won&apos;t work until you activate it.</p>}
          <div className="mt-5 flex gap-2">
            <SubmitButton className="flex-1" pendingText="Saving…">
              {initial.id ? "Save changes" : "Create promo code"}
            </SubmitButton>
          </div>
        </div>
      </aside>
    </form>
  );
}
