"use client";
// Checkout: traveller + contact + GST details on the left, live fare summary + promo + CTA on the right.
import { GSTIN_ERROR, validGstin } from "@/lib/gstin";
import { FareRulesBox } from "./fare-rules-box";
import type { SavedPick } from "@/lib/saved-travellers";
import { startTransition, useActionState, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, BadgeCheck, Building2, Car, Headset, Lock, Mail, Phone, ShieldCheck, User, Wallet, Zap, Luggage, Utensils, CreditCard, ChevronUp } from "lucide-react";
import { submitCheckoutAction, type ActionState } from "@/app/actions/booking";
import type { CheckoutInput, CheckoutItinerary, SelectedAddon, Traveller } from "@/lib/booking/types";
import { Alert, Button, Field, Input, Select } from "@/components/ui";
import { Spinner } from "@/components/ui/spinner";
import { isEmailAddress } from "@/lib/email-address";
import { OFFER } from "@/lib/site/offer";
import { cn, money } from "@/lib/format";
import { PromoBox, type PromoChip } from "./promo-box";
import type { CustomerPrice } from "@/lib/booking/customer-price";
import { TripCover, type CoverProps } from "./trip-cover";
import { SeatPicker } from "./seat-picker";
import { ConsentBox, PrivacyLink, TermsLink } from "@/components/legal/consent-box";

export interface CheckoutPrices extends CustomerPrice {
  promoCode: string | null;
}

export interface Employee {
  id: string;
  name: string;
  email?: string;
  phone?: string | null;
  department?: string | null;
  employeeCode?: string | null;
}

export interface CorporateInfo {
  companyName: string;
  employees: Employee[];
  canChoose: boolean;
  defaultTravellerId: string | null;
  violations: string[];
  needsApproval: boolean;
  billingMode: "WALLET" | "CREDIT" | "CARD";
  billingNote: string;
  lowFunds: boolean;
}

export interface TravellerSlot {
  type: Traveller["type"];
  label: string;
  age?: number;
}

type GstForm = { number: string; name: string; email: string; phone: string; address: string };

const EXTRAS = [
  { type: "baggage", list: "baggage", label: "Extra check-in baggage", none: "No extra baggage", icon: Luggage },
  { type: "meal", list: "meals", label: "Pre-book a meal", none: "No meal", icon: Utensils },
] as const;

const NATIONALITIES = [
  ["IN", "Indian"],
  ["US", "American"],
  ["GB", "British"],
  ["AE", "Emirati"],
  ["SG", "Singaporean"],
  ["AU", "Australian"],
  ["CA", "Canadian"],
  ["NP", "Nepalese"],
  ["LK", "Sri Lankan"],
  ["BD", "Bangladeshi"],
] as const;

const yearsBetween = (dob: string, on: string) => {
  const a = new Date(dob);
  const b = new Date(on);
  let y = b.getFullYear() - a.getFullYear();
  if (b.getMonth() < a.getMonth() || (b.getMonth() === a.getMonth() && b.getDate() < a.getDate())) y--;
  return y;
};

export function CheckoutForm(props: {
  bookingId: string;
  product: string;
  it: CheckoutItinerary;
  prices: CheckoutPrices;
  slots: TravellerSlot[];
  initialTravellers: Traveller[];
  initialAddons: SelectedAddon[];
  initialContact: { name: string; email: string; phone: string };
  initialGst: GstForm | null;
  promos: PromoChip[];
  corporate: CorporateInfo | null;
  travelDate: string; // YYYY-MM-DD
  /** Who takes the payment, as customers know them. */
  gateway: string;
  nights?: number;
  summary?: React.ReactNode;
  cover?: CoverProps | null;
  /** Signed-in shoppers: travellers saved earlier (undefined when signed out). */
  saved?: SavedPick[];
}) {
  const { bookingId, it, prices, slots, corporate, travelDate } = props;
  const isFlight = it.kind === "FLIGHT";
  const isInsurance = it.kind === "INSURANCE";
  const cover = props.cover ?? null;
  const [coverId, setCoverId] = useState<string | null | undefined>(cover?.selected ?? undefined);
  const coverPick = cover?.offers.find((o) => o.id === coverId) ?? null;
  // International insurance policies are issued against each traveller's passport and date of birth.
  // Some hotels ask for every guest's passport, or each adult's PAN.
  const hotelPassport = it.kind === "HOTEL" && it.requires.passport;
  const needDob = (t: { type: Traveller["type"] }) => isInsurance || !!coverPick || hotelPassport || (isFlight && (t.type !== "ADULT" || it.requires.dob));
  const needPassport = (t: { type: Traveller["type"] }) =>
    isInsurance || hotelPassport || (isFlight && t.type !== "INFANT" && (it.requires.passport || (!!coverPick && !!cover?.international)));
  const needPan = (t: { type: Traveller["type"] }) => it.kind === "HOTEL" && it.requires.pan && t.type === "ADULT";
  const [cabNotes, setCabNotes] = useState(() => (it.kind === "CAB" ? { flightNo: it.notes?.flightNo ?? "", request: it.notes?.request ?? "" } : { flightNo: "", request: "" }));

  const [travellers, setTravellers] = useState<Traveller[]>(() =>
    slots.map((s, i) => {
      const prev = props.initialTravellers[i];
      return {
        title: prev?.title ?? "",
        firstName: prev?.firstName ?? "",
        lastName: prev?.lastName ?? "",
        type: s.type,
        dob: prev?.dob ?? "",
        passportNo: prev?.passportNo ?? "",
        passportExpiry: prev?.passportExpiry ?? "",
        nationality: prev?.nationality ?? "IN",
        pan: prev?.pan ?? "",
      };
    }),
  );
  // One bag and one meal per traveller on each flight they are sold for: "0|baggage|<segment>" to code.
  const [addons, setAddons] = useState<Record<string, string>>(() => Object.fromEntries(props.initialAddons.filter((a) => a.type !== "seat").map((a) => [`${a.traveller}|${a.type}|${a.segmentId ?? ""}`, a.code])));
  const [seats, setSeats] = useState<SelectedAddon[]>(() => props.initialAddons.filter((a) => a.type === "seat"));
  const [contact, setContact] = useState(props.initialContact);
  const [gstOn, setGstOn] = useState(!!props.initialGst?.number);
  const [gst, setGst] = useState<GstForm>(props.initialGst ?? { number: "", name: "", email: "", phone: "", address: "" });
  const [travellerUserId, setTravellerUserId] = useState<string>(corporate?.defaultTravellerId ?? "");
  const [payByCard, setPayByCard] = useState(false);
  const [saveOn, setSaveOn] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [showFare, setShowFare] = useState(false);
  const [state, formAction, pending] = useActionState<ActionState, FormData>(submitCheckoutAction, undefined);
  const errorRef = useRef<HTMLDivElement>(null);

  // Prefill traveller 1 from the chosen employee (corporate).
  const applyEmployee = (id: string) => {
    setTravellerUserId(id);
    const emp = corporate?.employees.find((e) => e.id === id);
    if (!emp) return;
    const [first, ...rest] = emp.name.trim().split(/\s+/);
    setTravellers((ts) => ts.map((t, i) => (i === 0 ? { ...t, firstName: first ?? "", lastName: rest.join(" ") } : t)));
    // Only admins and approvers are sent colleagues' contact details; otherwise keep what is there.
    const { email } = emp;
    if (email) setContact((c) => ({ name: emp.name, email, phone: (emp.phone ?? c.phone).replace(/\D/g, "").slice(-10) }));
  };
  const didInit = useRef(false);
  useEffect(() => {
    if (didInit.current) return;
    didInit.current = true;
    if (corporate?.defaultTravellerId && !travellers[0]?.firstName) applyEmployee(corporate.defaultTravellerId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (state?.error) errorRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [state]);

  const selectedAddons: SelectedAddon[] = useMemo(() => {
    if (it.kind !== "FLIGHT") return [];
    const out: SelectedAddon[] = [];
    for (const [k, code] of Object.entries(addons)) {
      const [ti, type, seg] = k.split("|") as [string, "baggage" | "meal", string];
      const o = it.addons[type === "baggage" ? "baggage" : "meals"].find((x) => x.code === code && (x.segmentId ?? "") === seg);
      if (o) out.push({ traveller: Number(ti), type, code: o.code, label: o.label, amount: o.amount, segmentId: o.segmentId });
    }
    return [...out, ...seats];
  }, [addons, it, seats]);
  const addonsTotal = selectedAddons.reduce((a, x) => a + x.amount, 0);
  const coverTotal = coverPick?.price ?? 0;
  const total = prices.total - Math.round(prices.addonsTotal) + Math.round(addonsTotal) - Math.round(prices.insuranceTotal) + Math.round(coverTotal);

  const payload: CheckoutInput = {
    travellers: travellers.map((t) => ({
      ...t,
      firstName: t.firstName.trim(),
      lastName: t.lastName.trim(),
      gender: ["Mr", "Master"].includes(t.title) ? "M" : "F",
      dob: t.dob || undefined,
      passportNo: needPassport(t) ? t.passportNo?.trim().toUpperCase() || undefined : undefined,
      passportExpiry: needPassport(t) ? t.passportExpiry || undefined : undefined,
      nationality: needPassport(t) ? t.nationality : undefined,
      pan: needPan(t) ? t.pan?.trim().toUpperCase() || undefined : undefined,
    })),
    contact: { name: contact.name.trim(), email: contact.email.trim(), phone: contact.phone.replace(/\D/g, "") },
    addons: selectedAddons,
    gst: gstOn ? { ...gst, number: gst.number.trim().toUpperCase() } : null,
    cab: it.kind === "CAB" ? { flightNo: cabNotes.flightNo.trim() || undefined, request: cabNotes.request.trim() || undefined } : undefined,
    cover: coverPick ? { planId: coverPick.id, shownPrice: coverPick.price } : null,
  };

  function validate() {
    const e: Record<string, string> = {};
    travellers.forEach((t, i) => {
      const s = slots[i];
      if (!t.title) e[`t${i}.title`] = "Choose a title";
      if (!t.firstName.trim()) e[`t${i}.firstName`] = "Enter first name as on ID";
      else if (!/^[A-Za-z][A-Za-z .'-]*$/.test(t.firstName.trim())) e[`t${i}.firstName`] = "Use letters only";
      if (!t.lastName.trim()) e[`t${i}.lastName`] = "Enter last name as on ID";
      else if (!/^[A-Za-z][A-Za-z .'-]*$/.test(t.lastName.trim())) e[`t${i}.lastName`] = "Use letters only";
      if (needDob(s)) {
        if (!t.dob) e[`t${i}.dob`] = "Date of birth is required";
        else {
          const age = yearsBetween(t.dob, travelDate);
          if (new Date(t.dob) > new Date()) e[`t${i}.dob`] = "Date of birth can't be in the future";
          else if (isInsurance) return; // priced again for the real ages when the details are saved
          else if (it.kind === "HOTEL") {
            // a hotel's children can be any age under 18
          }
          else if (s.type === "INFANT" && age >= 2) e[`t${i}.dob`] = "Infants must be under 2 on the travel date";
          else if (s.type === "CHILD" && (age < 2 || age > 11)) e[`t${i}.dob`] = "Children must be 2–11 years on the travel date";
          else if (s.type === "ADULT" && age < 12) e[`t${i}.dob`] = "Adults must be 12 or older";
        }
      }
      if (needPassport(s)) {
        if (!t.passportNo?.trim()) e[`t${i}.passportNo`] = "Passport number is required";
        else if (!/^[A-Za-z0-9]{6,9}$/.test(t.passportNo.trim())) e[`t${i}.passportNo`] = "Enter a valid passport number";
        if (!t.passportExpiry) e[`t${i}.passportExpiry`] = "Expiry date is required";
        else if (t.passportExpiry <= travelDate) e[`t${i}.passportExpiry`] = "Passport must be valid beyond your travel date";
      }
    });
    if (it.kind === "HOTEL") {
      travellers.forEach((t, i) => {
        if (needPan(slots[i]) && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(t.pan?.trim().toUpperCase() ?? "")) e[`t${i}.pan`] = "Enter the PAN, such as ABCDE1234F";
      });
    }
    if (cabNotes.flightNo.trim() && !/^[A-Za-z0-9]{2}\s?-?\d{1,5}[A-Za-z]?$/.test(cabNotes.flightNo.trim())) e["cab.flightNo"] = "Enter a flight number like 6E 2134";
    if (!contact.name.trim()) e["contact.name"] = "Enter a contact name";
    if (!isEmailAddress(contact.email.trim())) e["contact.email"] = "Enter a valid email address";
    if (!/^[6-9]\d{9}$/.test(contact.phone.replace(/\D/g, ""))) e["contact.phone"] = "Enter a valid 10-digit mobile number";
    if (gstOn) {
      if (!validGstin(gst.number)) e["gst.number"] = GSTIN_ERROR;
      if (!gst.name.trim()) e["gst.name"] = "Registered company name is required";
      if (gst.email && !isEmailAddress(gst.email.trim())) e["gst.email"] = "Enter a valid email";
    }
    if (corporate?.canChoose && !travellerUserId) e["corp.traveller"] = "Choose who is travelling";
    return e;
  }

  function onSubmit(ev: React.FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const fd = new FormData(ev.currentTarget);
    const e = validate();
    if (fd.get("consent") !== "on") e.consent = "Please tick this box to continue";
    setErrors(e);
    const keys = Object.keys(e);
    if (keys.length) {
      const el = document.querySelector<HTMLElement>(`[data-err="${keys[0]}"]`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      el?.focus({ preventScroll: true });
      return;
    }
    startTransition(() => formAction(fd));
  }

  const setT = (i: number, patch: Partial<Traveller>) => {
    setTravellers((ts) => ts.map((t, j) => (j === i ? { ...t, ...patch } : t)));
    setErrors((e) => {
      const n = { ...e };
      for (const k of Object.keys(patch)) delete n[`t${i}.${k}`];
      return n;
    });
  };
  const clearErr = (k: string) => setErrors((e) => (e[k] ? Object.fromEntries(Object.entries(e).filter(([x]) => x !== k)) : e));

  const isCorp = !!corporate;
  const walletPay = isCorp && corporate.billingMode !== "CARD" && !payByCard;
  const cta = isCorp && corporate.needsApproval ? "Send for approval" : walletPay ? (corporate!.billingMode === "WALLET" ? "Confirm & charge wallet" : "Confirm & bill credit line") : "Continue to payment";
  const pendingCta = isCorp && corporate.needsApproval ? "Sending…" : walletPay ? "Confirming…" : "Taking you to payment…";
  const baseLabel = it.kind === "FLIGHT" ? "Base fare & taxes" : it.kind === "HOTEL" ? `Room charges & taxes${props.nights ? ` (${props.nights} night${props.nights > 1 ? "s" : ""})` : ""}` : it.kind === "CAB" ? "Cab fare" : "Insurance premium";

  const fareRows = (
    <dl className="space-y-2.5 text-sm">
      <Row label={baseLabel} value={money(prices.fare)} />
      {isFlight && (() => {
        const extras = selectedAddons.filter((a) => a.type !== "seat");
        const extrasTotal = extras.reduce((a, x) => a + x.amount, 0);
        const seatTotal = addonsTotal - extrasTotal;
        return (
          <>
            <Row label={`Add-ons${extras.length ? ` (${extras.length})` : ""}`} value={extrasTotal ? money(extrasTotal) : "₹0"} muted={!extrasTotal} />
            {seats.length > 0 && <Row label={`Seats (${seats.map((x) => x.code).join(", ")})`} value={seatTotal ? money(seatTotal) : "Free"} muted={!seatTotal} />}
          </>
        );
      })()}
      {coverPick && <Row label="Travel insurance (TripSafe)" value={money(coverTotal)} />}
      <Row label="Convenience fee" value={money(prices.convenienceFee)} />
      <Row label="GST on convenience fee" value={money(prices.gstOnFee)} />
      {prices.discount > 0 && <Row label={`Promo discount${prices.promoCode ? ` (${prices.promoCode})` : ""}`} value={`− ${money(prices.discount)}`} good />}
      <div className="flex items-baseline justify-between border-t border-dashed border-ink-200 pt-3">
        <dt className="font-bold text-ink-900">Total</dt>
        <dd className="text-xl font-extrabold text-ink-900 tabular">{money(total)}</dd>
      </div>
    </dl>
  );

  const ctaButton = (extra?: string) => (
    <Button type="submit" form="checkout-form" size="lg" variant={walletPay || (isCorp && corporate.needsApproval) ? "primary" : "accent"} disabled={pending} aria-busy={pending} className={cn("w-full", extra)}>
      {pending ? (
        <>
          <Spinner className="h-4 w-4" /> {pendingCta}
        </>
      ) : (
        <>
          {!walletPay && !(isCorp && corporate.needsApproval) && <Lock className="h-4 w-4" />}
          {cta}
        </>
      )}
    </Button>
  );

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px] lg:items-start">
      <div className="min-w-0 space-y-6">
      {props.summary}
      <form id="checkout-form" onSubmit={onSubmit} noValidate className="space-y-6">
        <input type="hidden" name="bookingId" value={bookingId} />
        <input type="hidden" name="payload" value={JSON.stringify(payload)} />
        <input type="hidden" name="travellerUserId" value={travellerUserId} />
        <input type="hidden" name="payByCard" value={payByCard ? "1" : ""} />
        <input type="hidden" name="saveTravellers" value={props.saved && saveOn ? "1" : ""} />

        {/* Corporate: who's travelling + policy */}
        {corporate && (
          <Section icon={<Building2 className="h-4 w-4" />} title="Booking for" sub={corporate.companyName}>
            {corporate.canChoose ? (
              <Field label="Traveller" error={errors["corp.traveller"]}>
                <Select data-err="corp.traveller" value={travellerUserId} onChange={(e) => (applyEmployee(e.target.value), clearErr("corp.traveller"))} aria-label="Choose employee">
                  <option value="">Select an employee</option>
                  {corporate.employees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                      {e.department ? ` · ${e.department}` : ""}
                      {e.employeeCode ? ` (${e.employeeCode})` : ""}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : (
              <p className="text-sm text-ink-700">
                You&apos;re booking for yourself as <span className="font-semibold">{corporate.employees.find((e) => e.id === travellerUserId)?.name ?? "an employee"}</span>.
              </p>
            )}
            <div className="mt-4">
              {corporate.violations.length === 0 ? (
                <div className="flex items-center gap-2.5 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
                  <BadgeCheck className="h-5 w-5 text-emerald-600" /> Within your company&apos;s travel policy
                  {corporate.needsApproval && <span className="font-normal text-emerald-700">· your company asks for approval on every trip</span>}
                </div>
              ) : (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                  <p className="flex items-center gap-2 font-semibold">
                    <AlertTriangle className="h-4 w-4" /> Outside travel policy
                  </p>
                  <ul className="mt-1.5 list-disc space-y-0.5 pl-6">
                    {corporate.violations.map((v) => (
                      <li key={v}>{v}</li>
                    ))}
                  </ul>
                  {corporate.needsApproval && <p className="mt-2 font-semibold">This trip needs approval from your manager.</p>}
                </div>
              )}
            </div>
          </Section>
        )}

        {/* Travellers */}
        <Section icon={<User className="h-4 w-4" />} title="Traveller details" sub={isFlight || isInsurance ? `Enter names exactly as they appear on the ${OFFER.international ? "passport or " : ""}government ID.` : it.kind === "CAB" ? "We'll share these with your driver." : "We'll share these with the hotel."}>
          <div className="space-y-5">
            {travellers.map((t, i) => {
              const s = slots[i];
              const titles = s.type === "ADULT" ? ["Mr", "Ms", "Mrs"] : ["Master", "Miss"];
              return (
                <fieldset key={i} className={cn(i > 0 && "border-t border-ink-100 pt-5")}>
                  <legend className="mb-3 flex items-center gap-2 text-sm font-bold text-ink-900">
                    <span className="grid h-6 w-6 place-items-center rounded-full bg-brand-600 text-xs text-white">{i + 1}</span>
                    {s.label}
                  </legend>
                  {(() => {
                    const used = new Set(travellers.filter((_, j) => j !== i).map((x) => `${x.firstName}|${x.lastName}`.toLowerCase()));
                    const picks = (props.saved ?? []).filter((p) => p.type === s.type && !used.has(`${p.firstName}|${p.lastName}`.toLowerCase()));
                    if (!picks.length) return null;
                    return (
                      <div className="-mt-1 mb-3 flex flex-wrap gap-2">
                        {picks.slice(0, 6).map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() =>
                              setT(i, {
                                title: p.title,
                                firstName: p.firstName,
                                lastName: p.lastName,
                                dob: p.dob ?? t.dob,
                                gender: p.gender ?? t.gender,
                                nationality: p.nationality ?? t.nationality,
                                passportNo: p.passportNo ?? t.passportNo,
                                passportExpiry: p.passportExpiry ?? t.passportExpiry,
                              })
                            }
                            className={cn(
                              "min-h-9 rounded-full border px-3 text-xs font-semibold transition",
                              `${t.firstName}|${t.lastName}`.toLowerCase() === `${p.firstName}|${p.lastName}`.toLowerCase() ? "border-brand-600 bg-brand-50 text-brand-700" : "border-ink-200 text-ink-700 hover:border-brand-300",
                            )}
                          >
                            {p.firstName} {p.lastName}
                          </button>
                        ))}
                      </div>
                    );
                  })()}
                  <div className="grid gap-3 sm:grid-cols-[110px_1fr_1fr]">
                    <Field label="Title" error={errors[`t${i}.title`]}>
                      <Select data-err={`t${i}.title`} value={t.title} onChange={(e) => setT(i, { title: e.target.value })} aria-label={`Title, ${s.label}`} aria-invalid={!!errors[`t${i}.title`]}>
                        <option value="" disabled>
                          Select
                        </option>
                        {titles.map((x) => (
                          <option key={x}>{x}</option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="First & middle name" error={errors[`t${i}.firstName`]}>
                      <Input data-err={`t${i}.firstName`} value={t.firstName} onChange={(e) => setT(i, { firstName: e.target.value })} autoComplete={i === 0 ? "given-name" : "off"} aria-invalid={!!errors[`t${i}.firstName`]} placeholder="e.g. Priya" />
                    </Field>
                    <Field label="Last name" error={errors[`t${i}.lastName`]}>
                      <Input data-err={`t${i}.lastName`} value={t.lastName} onChange={(e) => setT(i, { lastName: e.target.value })} autoComplete={i === 0 ? "family-name" : "off"} aria-invalid={!!errors[`t${i}.lastName`]} placeholder="e.g. Sharma" />
                    </Field>
                  </div>
                  {(needDob(s) || needPassport(s)) && (
                    <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      {needDob(s) && (
                        <Field label="Date of birth" error={errors[`t${i}.dob`]}>
                          <Input data-err={`t${i}.dob`} type="date" max={new Date().toISOString().slice(0, 10)} value={t.dob ?? ""} onChange={(e) => setT(i, { dob: e.target.value })} aria-invalid={!!errors[`t${i}.dob`]} />
                        </Field>
                      )}
                      {needPassport(s) && (
                        <>
                          <Field label="Passport number" error={errors[`t${i}.passportNo`]}>
                            <Input data-err={`t${i}.passportNo`} value={t.passportNo ?? ""} onChange={(e) => setT(i, { passportNo: e.target.value.toUpperCase() })} maxLength={9} aria-invalid={!!errors[`t${i}.passportNo`]} placeholder="e.g. Z1234567" />
                          </Field>
                          <Field label="Passport expiry" error={errors[`t${i}.passportExpiry`]}>
                            <Input data-err={`t${i}.passportExpiry`} type="date" min={travelDate} value={t.passportExpiry ?? ""} onChange={(e) => setT(i, { passportExpiry: e.target.value })} aria-invalid={!!errors[`t${i}.passportExpiry`]} />
                          </Field>
                          <Field label="Nationality">
                            <Select value={t.nationality ?? "IN"} onChange={(e) => setT(i, { nationality: e.target.value })} aria-label="Nationality">
                              {NATIONALITIES.map(([c, n]) => (
                                <option key={c} value={c}>
                                  {n}
                                </option>
                              ))}
                            </Select>
                          </Field>
                        </>
                      )}
                    </div>
                  )}
                  {needPan(s) && (
                    <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <Field label="PAN" error={errors[`t${i}.pan`]}>
                        <Input data-err={`t${i}.pan`} value={t.pan ?? ""} onChange={(e) => setT(i, { pan: e.target.value.toUpperCase() })} maxLength={10} autoComplete="off" aria-invalid={!!errors[`t${i}.pan`]} placeholder="e.g. ABCDE1234F" />
                      </Field>
                    </div>
                  )}
                  {it.kind === "FLIGHT" && s.type !== "INFANT" && (it.addons.baggage.length > 0 || it.addons.meals.length > 0) && (
                    <div className="mt-3 grid gap-3 rounded-xl bg-ink-50 p-3 sm:grid-cols-2">
                      {EXTRAS.flatMap((x) =>
                        [...new Set(it.addons[x.list].map((o) => o.segmentId ?? ""))].map((seg) => {
                          const key = `${i}|${x.type}|${seg}`;
                          // Named by route when the trip has more than one flight, so a bag for the return isn't taken for the way out.
                          const leg = Object.keys(it.legs).length > 1 ? it.legs[seg] : undefined;
                          return (
                            <Field key={key} label={<span className="inline-flex items-center gap-1.5"><x.icon className="h-3.5 w-3.5" /> {x.label}{leg ? ` · ${leg}` : ""}</span>}>
                              <Select value={addons[key] ?? ""} onChange={(e) => setAddons((a) => ({ ...a, [key]: e.target.value }))} aria-label={`${x.label}${leg ? ` ${leg}` : ""}, ${s.label}`}>
                                <option value="">{x.none}</option>
                                {it.addons[x.list].filter((o) => (o.segmentId ?? "") === seg).map((o) => (
                                  <option key={o.code} value={o.code}>
                                    {o.label} · {money(o.amount)}
                                  </option>
                                ))}
                              </Select>
                            </Field>
                          );
                        }),
                      )}
                    </div>
                  )}
                </fieldset>
              );
            })}
            {props.saved && (
              <label className="flex min-h-11 cursor-pointer items-center gap-3 border-t border-ink-100 pt-4 text-sm text-ink-700">
                <input type="checkbox" checked={saveOn} onChange={(e) => setSaveOn(e.target.checked)} className="h-5 w-5 rounded accent-brand-600" />
                Save these travellers to my account for faster booking next time
              </label>
            )}
          </div>
        </Section>

        {it.kind === "FLIGHT" && it.seatSelection && (
          <SeatPicker
            bookingId={bookingId}
            travellers={travellers.map((t, i) => ({ index: i, label: slots[i]?.label ?? `Traveller ${i + 1}`, name: `${t.firstName} ${t.lastName}`.trim(), type: t.type }))}
            initial={props.initialAddons}
            onChange={setSeats}
            reloadKey={state?.error}
          />
        )}

        {cover && cover.offers.length > 0 && <TripCover {...cover} value={coverId} onChange={setCoverId} pax={travellers.length} />}

        {it.kind === "CAB" && (
          <Section icon={<Car className="h-4 w-4" />} title="Ride details" sub="Optional. Shared with the driver.">
            <div className="grid gap-3 sm:grid-cols-[220px_1fr]">
              {it.tripType === "AIRPORT" && (
                <Field label="Flight number (for airport pickups)" error={errors["cab.flightNo"]}>
                  <Input
                    data-err="cab.flightNo"
                    value={cabNotes.flightNo}
                    onChange={(e) => (setCabNotes({ ...cabNotes, flightNo: e.target.value.toUpperCase().slice(0, 9) }), clearErr("cab.flightNo"))}
                    placeholder="e.g. 6E 2134"
                    aria-invalid={!!errors["cab.flightNo"]}
                  />
                </Field>
              )}
              <Field label="Special request">
                <Input value={cabNotes.request} onChange={(e) => setCabNotes({ ...cabNotes, request: e.target.value.slice(0, 200) })} placeholder="e.g. Child seat, extra luggage" />
              </Field>
            </div>
          </Section>
        )}

        {/* Contact */}
        <Section icon={<Mail className="h-4 w-4" />} title="Contact details" sub="Your e-ticket / voucher and updates go here.">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Full name" error={errors["contact.name"]}>
              <Input data-err="contact.name" value={contact.name} onChange={(e) => (setContact({ ...contact, name: e.target.value }), clearErr("contact.name"))} autoComplete="name" aria-invalid={!!errors["contact.name"]} />
            </Field>
            <Field label="Email" error={errors["contact.email"]}>
              <Input data-err="contact.email" type="email" inputMode="email" value={contact.email} onChange={(e) => (setContact({ ...contact, email: e.target.value }), clearErr("contact.email"))} autoComplete="email" aria-invalid={!!errors["contact.email"]} placeholder="you@example.com" />
            </Field>
            <Field label="Mobile number" error={errors["contact.phone"]}>
              <div className="relative">
                <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center gap-1 pl-3.5 text-sm font-semibold text-ink-500">
                  <Phone className="h-3.5 w-3.5" /> +91
                </span>
                <Input
                  data-err="contact.phone"
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  value={contact.phone}
                  onChange={(e) => (setContact({ ...contact, phone: e.target.value.replace(/\D/g, "").slice(0, 10) }), clearErr("contact.phone"))}
                  autoComplete="tel-national"
                  className="pl-16 tabular"
                  aria-invalid={!!errors["contact.phone"]}
                  placeholder="98765 43210"
                />
              </div>
            </Field>
          </div>
        </Section>

        {/* GST */}
        <Section
          icon={<CreditCard className="h-4 w-4" />}
          title="GST details"
          sub="Optional. Claim input tax credit on your business travel."
          action={
            <label className="relative inline-flex cursor-pointer items-center">
              <input type="checkbox" className="peer sr-only" checked={gstOn} onChange={(e) => setGstOn(e.target.checked)} aria-label="Use GST for this booking" />
              <span className="h-7 w-12 rounded-full bg-ink-200 transition peer-checked:bg-brand-600 peer-focus-visible:ring-4 peer-focus-visible:ring-brand-500/20" />
              <span className="absolute left-1 top-1 h-5 w-5 rounded-full bg-white shadow transition peer-checked:translate-x-5" />
            </label>
          }
        >
          {gstOn ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="GSTIN" error={errors["gst.number"]}>
                <Input data-err="gst.number" value={gst.number} onChange={(e) => (setGst({ ...gst, number: e.target.value.toUpperCase().slice(0, 15) }), clearErr("gst.number"))} className="uppercase tabular" placeholder="29ABCDE1234F1Z5" aria-invalid={!!errors["gst.number"]} />
              </Field>
              <Field label="Registered company name" error={errors["gst.name"]}>
                <Input data-err="gst.name" value={gst.name} onChange={(e) => (setGst({ ...gst, name: e.target.value }), clearErr("gst.name"))} aria-invalid={!!errors["gst.name"]} />
              </Field>
              <Field label="Company email" error={errors["gst.email"]}>
                <Input type="email" value={gst.email} onChange={(e) => (setGst({ ...gst, email: e.target.value }), clearErr("gst.email"))} />
              </Field>
              <Field label="Company phone">
                <Input type="tel" value={gst.phone} onChange={(e) => setGst({ ...gst, phone: e.target.value })} />
              </Field>
              <Field label="Registered address" className="sm:col-span-2">
                <Input value={gst.address} onChange={(e) => setGst({ ...gst, address: e.target.value })} />
              </Field>
            </div>
          ) : (
            <button type="button" onClick={() => setGstOn(true)} className="text-sm font-semibold text-brand-600 hover:text-brand-700">
              + Use GST for this booking
            </button>
          )}
        </Section>

        {/* Corporate billing */}
        {corporate && (
          <Section icon={<Wallet className="h-4 w-4" />} title="Payment">
            <div className={cn("rounded-xl px-4 py-3 text-sm", corporate.lowFunds && !payByCard ? "bg-rose-50 text-rose-800" : "bg-brand-50 text-brand-900")}>
              <p className="font-semibold">{corporate.billingNote}</p>
              {corporate.lowFunds && !payByCard && <p className="mt-0.5">Not enough balance for this booking. Ask your travel admin to top up, or pay by card.</p>}
            </div>
            {corporate.billingMode !== "CARD" && (
              <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-3 text-sm text-ink-700">
                <input type="checkbox" checked={payByCard} onChange={(e) => setPayByCard(e.target.checked)} className="h-5 w-5 rounded accent-brand-600" />
                Pay by card instead
              </label>
            )}
          </Section>
        )}

        {it.kind === "FLIGHT" && <FareRulesBox bookingId={bookingId} refundable={it.refundable} />}

        <div className="rounded-2xl border border-ink-100 bg-white p-5 shadow-soft">
          <ConsentBox error={errors.consent} onChange={() => clearErr("consent")}>
            I agree to MaxTravel&apos;s <TermsLink />,{" "}
            <a href="/refund-policy" target="_blank" rel="noopener" className="font-semibold text-ink-800 underline underline-offset-2 hover:text-brand-700">cancellation policy</a> and the {it.kind === "FLIGHT" ? "airline's fare rules" : it.kind === "HOTEL" ? "property's policies" : it.kind === "CAB" ? "partner's ride policy" : "insurer's policy wording"}, and to these details being used and shared to make this booking, as the <PrivacyLink /> explains. If I&apos;m booking for others, they have agreed too.
          </ConsentBox>
        </div>
      </form>
      </div>

      {/* Summary column */}
      <aside className="space-y-4 pb-28 lg:sticky lg:top-24 lg:pb-0">
        {state?.error && (
          <div ref={errorRef}>
            <Alert tone="error" title="We couldn't continue">
              {state.error}
            </Alert>
          </div>
        )}
        <div className="rounded-2xl border border-ink-100 bg-white p-5 shadow-soft">
          <h2 className="mb-4 text-base font-bold text-ink-900">Fare summary</h2>
          {fareRows}
          <div className="mt-5 hidden lg:block">{ctaButton()}</div>
        </div>
        <PromoBox bookingId={bookingId} applied={prices.promoCode} discount={prices.discount} promos={props.promos} />
        <ul className="grid grid-cols-3 gap-2 text-center text-[11px] font-medium text-ink-600">
          <li className="flex flex-col items-center gap-1.5 rounded-xl bg-white p-3 ring-1 ring-ink-100">
            <ShieldCheck className="h-5 w-5 text-emerald-600" /> Secure payment via {props.gateway}
          </li>
          <li className="flex flex-col items-center gap-1.5 rounded-xl bg-white p-3 ring-1 ring-ink-100">
            <Zap className="h-5 w-5 text-accent-500" /> Tickets by email
          </li>
          <li className="flex flex-col items-center gap-1.5 rounded-xl bg-white p-3 ring-1 ring-ink-100">
            <Headset className="h-5 w-5 text-brand-600" /> Help 9 AM–9 PM
          </li>
        </ul>
      </aside>

      {/* Mobile bottom bar */}
      <div data-bottom-bar className="fixed inset-x-0 bottom-0 z-40 border-t border-ink-100 bg-white/95 shadow-[0_-8px_24px_rgb(19_23_47/0.1)] backdrop-blur lg:hidden">
        {showFare && <div className="max-h-[50dvh] overflow-y-auto border-b border-ink-100 px-4 py-4">{fareRows}</div>}
        <div className="flex items-center gap-3 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <button type="button" onClick={() => setShowFare((v) => !v)} className="flex min-h-11 flex-col items-start text-left" aria-expanded={showFare} aria-label="Show fare breakdown">
            <span className="text-lg font-extrabold leading-tight text-ink-900 tabular">{money(total)}</span>
            <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-brand-600">
              Fare details <ChevronUp className={cn("h-3.5 w-3.5 transition", !showFare && "rotate-180")} />
            </span>
          </button>
          <div className="flex-1">{ctaButton("h-12 text-sm")}</div>
        </div>
      </div>
    </div>
  );
}

function Section({ icon, title, sub, action, children }: { icon: React.ReactNode; title: string; sub?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-ink-100 bg-white p-5 shadow-soft sm:p-6">
      <div className="mb-4 flex items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600">{icon}</span>
          <div>
            <h2 className="text-base font-bold text-ink-900">{title}</h2>
            {sub && <p className="text-sm text-ink-500">{sub}</p>}
          </div>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function Row({ label, value, good, muted }: { label: string; value: string; good?: boolean; muted?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-ink-600">{label}</dt>
      <dd className={cn("font-semibold tabular", good ? "text-emerald-600" : muted ? "text-ink-400" : "text-ink-900")}>{value}</dd>
    </div>
  );
}
