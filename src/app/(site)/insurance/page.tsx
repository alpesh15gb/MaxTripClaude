import { amountOnly, tidyCoverText } from "@/lib/insurance-text";
import { quoteCover } from "@/lib/booking/flight-cover";
import { searchError } from "@/lib/search/friendly";
import { currentVisitor, takeLiveSearch } from "@/lib/search/limit";
import type { Metadata } from "next";
import { pageMetadata } from "@/lib/site/seo";
import { Check, HeartPulse, Minus, PlaneTakeoff, ShieldCheck, Luggage, Users, CalendarDays, Globe2, Headset, Smartphone, BadgeCheck } from "lucide-react";
import { ASSISTANCE, DISCLAIMER } from "@/lib/providers/tripsafe/plans";
import { InsuranceSearchForm } from "@/components/search/insurance-search-form";
import { ProductHero, ResultsBar } from "@/components/booking/product-hero";
import { StartBookingButton } from "@/components/checkout/start-booking-button";
import { EmptyState, LinkButton } from "@/components/ui";
import { Maxi } from "@/components/maxi";
import type { InsurancePlan, InsuranceSearch } from "@/lib/providers";
import { DateNotice } from "@/components/search/date-notice";
import { get, insuranceTrip, parseInsuranceSearch } from "@/lib/search-params";
import { feeNote, priceList } from "@/lib/pricing";
import { currentActor } from "@/app/actions/booking";
import { track } from "@/lib/funnel";
import { cn, fmtDate, money, parseDay } from "@/lib/format";

type SP = Promise<Record<string, string | string[] | undefined>>;
export const metadata: Metadata = pageMetadata({ title: "Travel insurance", description: "Compare TripSafe travel insurance plans for international trips, insured by Aditya Birla Health Insurance, with 24/7 assistance and no medical check-ups.", path: "/insurance" });

const lakh = (n: number) => (n >= 10000000 ? `₹${(n / 10000000).toLocaleString("en-IN", { maximumFractionDigits: 2 })} Cr` : `₹${(n / 100000).toLocaleString("en-IN", { maximumFractionDigits: 1 })} L`);

export default async function InsurancePage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const q = parseInsuranceSearch(sp);
  if (!q) return <Landing trip={insuranceTrip(sp) ?? undefined} />;
  let plans: InsurancePlan[] = [];
  let error: string | null = null;
  try {
    takeLiveSearch(await currentVisitor());
    plans = await quoteCover(q);
  } catch (e) {
    error = searchError(e, "We couldn't get insurance plans just now. Please try again in a moment.");
  }
  const actor = await currentActor();
  const fees = await feeNote("INSURANCE", actor.channel);
  const prices = await priceList(plans, (p) => p.premium, () => ({ product: "INSURANCE", channel: actor.channel, companyId: actor.companyId }));
  const days = Math.max(1, Math.round((parseDay(q.endDate).getTime() - parseDay(q.startDate).getTime()) / 86400000) + 1);
  if (!error) await track({
    product: "INSURANCE",
    stage: "RESULTS",
    search: q,
    searchLabel: `${q.destination} · ${fmtDate(q.startDate)} – ${fmtDate(q.endDate)} · ${q.travellers} traveller${q.travellers > 1 ? "s" : ""}`,
    userId: actor.userId,
    detail: `${plans.length} plans`,
  });
  const richest = [...plans].sort((a, b) => b.covers.length - a.covers.length)[0];
  const labels = [...new Set([...(richest?.covers.map((c) => c.label) ?? []), ...plans.flatMap((p) => p.covers.map((c) => c.label))])];
  const deductible = (l: string) => plans.flatMap((p) => p.covers).find((c) => c.label === l)?.deductible;
  const hasDeductibles = plans.some((p) => p.covers.some((c) => c.deductible));
  const extras = plans[0]?.extras ?? [];
  const searchJson = JSON.stringify(q);

  return (
    <div className="min-h-dvh bg-ink-50 pb-16">
      <ResultsBar>
        <InsuranceSearchForm initial={q} compact />
      </ResultsBar>
      <div className="container-page py-6 sm:py-8">
        <DateNotice asked={get(sp, "start")} used={q.startDate} what="start" />
        {error || !plans.length ? (
          <EmptyState art={<Maxi pose={error ? "sorry" : "searching"} className="h-28" />} title="No plans available" body={error ?? "Try different dates."} action={<LinkButton href="/insurance" variant="secondary">New search</LinkButton>} />
        ) : (
          <>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.14em] text-accent-600">{plans[0]?.product ?? "International trip"}</p>
                <h1 className="text-xl font-extrabold tracking-tight text-ink-900 sm:text-2xl">Plans for your trip to {q.destination}</h1>
                <p className="mt-1 text-sm text-ink-600">{fees}</p>
              </div>
              <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-600">
                <span className="flex items-center gap-1.5"><CalendarDays className="h-4 w-4 text-ink-400" /> {fmtDate(q.startDate)} – {fmtDate(q.endDate)} · {days} day{days > 1 ? "s" : ""}</span>
                <span className="flex items-center gap-1.5"><Users className="h-4 w-4 text-ink-400" /> {q.travellers} traveller{q.travellers > 1 ? "s" : ""} (age {q.ages.join(", ")})</span>
              </div>
            </div>

            <ul className={cn("mt-6 grid gap-5 lg:items-stretch", plans.length === 1 ? "max-w-md" : plans.length === 2 ? "sm:grid-cols-2 lg:max-w-4xl" : "sm:grid-cols-2 lg:grid-cols-3")}>
              {plans.map((p, i) => (
                <li key={p.id} className={cn("animate-fade-up", p.recommended ? "lg:-my-2" : "")} style={{ animationDelay: `${i * 60}ms` }}>
                  <PlanCard p={p} price={prices[i]} travellers={q.travellers} searchJson={searchJson} />
                </li>
              ))}
            </ul>

            <section className="mt-10 overflow-hidden rounded-2xl border border-ink-100 bg-white shadow-soft">
              <div className="border-b border-ink-100 px-5 py-4">
                <h2 className="text-lg font-bold text-ink-900">Compare what&apos;s covered</h2>
                <p className="text-sm text-ink-500">Maximum benefit per traveller{plans[0]?.sumInsuredLabel ? ", in US dollars" : ""}. Policy wording applies.</p>
              </div>
              <div className="relative overflow-x-auto">
                <table className="w-full min-w-[960px] text-sm">
                  <thead>
                    <tr className="bg-ink-50 text-left">
                      <th scope="col" className="sticky left-0 bg-ink-50 px-5 py-3 font-semibold text-ink-500">Benefit</th>
                      {plans.map((p) => (
                        <th key={p.id} scope="col" className={cn("px-4 py-3 font-bold text-ink-900", p.recommended && "bg-brand-50 text-brand-800")}>
                          {p.name}
                        </th>
                      ))}
                      {hasDeductibles && <th scope="col" className="px-4 py-3 font-semibold text-ink-500">Deductible</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink-100">
                    {!plans[0]?.sumInsuredLabel && (
                      <tr>
                        <th scope="row" className="px-5 py-3 text-left font-medium text-ink-700">Sum insured</th>
                        {plans.map((p) => (
                          <td key={p.id} className={cn("px-5 py-3 font-bold text-ink-900 tabular", p.recommended && "bg-brand-50/50")}>{lakh(p.sumInsured)}</td>
                        ))}
                      </tr>
                    )}
                    {labels.map((l) => (
                      <tr key={l}>
                        <th scope="row" className="sticky left-0 bg-white px-5 py-3 text-left font-medium text-ink-700">{l}</th>
                        {plans.map((p) => {
                          const c = p.covers.find((x) => x.label === l);
                          const has = c && c.amount !== "—";
                          return (
                            <td key={p.id} className={cn("px-4 py-3", p.recommended && "bg-brand-50/50")}>
                              {has ? (
                                <span className="inline-flex items-start gap-1.5 font-semibold text-ink-800"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" /> {tidyCoverText(c!.amount)}</span>
                              ) : (
                                <span className="inline-flex items-center text-ink-300"><Minus className="h-4 w-4" aria-hidden /><span className="sr-only">Not included</span></span>
                              )}
                            </td>
                          );
                        })}
                        {hasDeductibles && <td className="px-4 py-3 text-ink-500">{deductible(l) ?? "–"}</td>}
                      </tr>
                    ))}
                    <tr>
                      <th scope="row" className="sticky left-0 bg-white px-5 py-3 text-left font-medium text-ink-700">Insurer</th>
                      {plans.map((p) => (
                        <td key={p.id} className={cn("px-4 py-3 text-ink-600", p.recommended && "bg-brand-50/50")}>{p.insurer}</td>
                      ))}
                      {hasDeductibles && <td />}
                    </tr>
                    <tr>
                      <th scope="row" className="sticky left-0 bg-white px-5 py-3 text-left font-medium text-ink-700">Price (all travellers)</th>
                      {plans.map((p, i) => (
                        <td key={p.id} className={cn("px-4 py-3 text-base font-extrabold text-ink-900 tabular", p.recommended && "bg-brand-50/50")}>{money(prices[i])}</td>
                      ))}
                      {hasDeductibles && <td />}
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>
            {extras.length > 0 && (
              <section className="mt-6 grid gap-5 lg:grid-cols-2">
                <div className="rounded-2xl border border-ink-100 bg-white p-5 shadow-soft">
                  <h2 className="text-lg font-bold text-ink-900">Included with every plan</h2>
                  <ul className="mt-3 space-y-2.5">
                    {extras.map((x) => (
                      <li key={x} className="flex items-start gap-2.5 text-sm text-ink-700">
                        <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" /> {x}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-2xl border border-ink-100 bg-white p-5 shadow-soft">
                  <h2 className="text-lg font-bold text-ink-900">24/7 assistance abroad</h2>
                  <ul className="mt-3 grid gap-x-4 gap-y-2 text-sm text-ink-700 sm:grid-cols-2">
                    {ASSISTANCE.map((x) => (
                      <li key={x} className="flex items-start gap-2">
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" /> {x}
                      </li>
                    ))}
                  </ul>
                </div>
              </section>
            )}
            <p className="mx-auto mt-5 max-w-3xl text-center text-xs leading-relaxed text-ink-500">
              {plans[0]?.product ? DISCLAIMER : "The policy is issued by the insurer named above."} MaxTravel arranges the policy on your behalf.
            </p>
          </>
        )}
      </div>
    </div>
  );
}

function PlanCard({ p, price, travellers, searchJson }: { p: InsurancePlan; price: number; travellers: number; searchJson: string }) {
  return (
    <article
      className={cn(
        "relative flex h-full flex-col rounded-3xl border bg-white p-6 shadow-soft transition hover:shadow-lift",
        p.recommended ? "border-brand-500 ring-4 ring-brand-500/10 lg:py-8" : "border-ink-100",
      )}
    >
      {p.recommended && (
        <span className="absolute -top-3 left-6 rounded-full bg-gradient-to-r from-brand-600 to-brand-500 px-3 py-1 text-xs font-bold text-white shadow-glow">Recommended</span>
      )}
      <p className="text-xs font-semibold text-ink-500">{p.product ?? p.insurer}</p>
      <h2 className="mt-1 text-xl font-extrabold tracking-tight text-ink-900">{p.name}</h2>
      <div className="mt-4 rounded-2xl bg-ink-50 p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">{p.sumInsuredLabel ? "In-patient care, per traveller" : "Sum insured"}</p>
        <p className="text-2xl font-extrabold text-ink-900 tabular">{p.sumInsuredLabel ? amountOnly(p.sumInsuredLabel) : lakh(p.sumInsured)}</p>
      </div>
      <ul className="mt-5 flex-1 space-y-2.5">
        {p.highlights.map((h) => (
          <li key={h} className="flex items-start gap-2.5 text-sm text-ink-700">
            <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-emerald-50 text-emerald-600">
              <Check className="h-3.5 w-3.5" strokeWidth={3} />
            </span>
            {tidyCoverText(h)}
          </li>
        ))}
      </ul>
      <div className="mt-6 border-t border-dashed border-ink-200 pt-5">
        <div className="flex items-end justify-between">
          <div>
            <p className="text-3xl font-extrabold tracking-tight text-ink-900 tabular">{money(price)}</p>
            <p className="text-xs text-ink-500">
              {travellers > 1 ? `for ${travellers} travellers` : "for 1 traveller"}, by age. We check it against dates of birth before you pay.
            </p>
          </div>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-ink-500">{p.product ? `Group policy from ${p.insurer}, held by TripJack Pvt Ltd. Read the policy wording on the insurer's website before you buy.` : `Issued by ${p.insurer}.`}</p>
        <StartBookingButton
          fields={{ product: "INSURANCE", search: searchJson, planId: p.id }}
          className="mt-4"
          buttonClassName="w-full"
          variant={p.recommended ? "primary" : "outline"}
          size="lg"
          pendingText="Preparing policy…"
          ariaLabel={`Buy ${p.name}`}
        >
          Buy {p.name}
        </StartBookingButton>
      </div>
    </article>
  );
}

function Landing({ trip }: { trip?: Partial<InsuranceSearch> }) {
  const why = [
    { icon: HeartPulse, t: "Medical emergencies", d: "In-patient and outpatient care abroad, plus medical evacuation." },
    { icon: PlaneTakeoff, t: "Trip cancellation & delay", d: "Cover for cancellations, delays and missed connections." },
    { icon: Luggage, t: "Baggage & passport loss", d: "Compensation for lost or delayed bags and lost passports." },
    { icon: Globe2, t: "Worldwide assistance", d: "24/7 help from Across Assist, wherever you are." },
  ];
  return (
    <div className="min-h-dvh bg-ink-50 pb-20">
      <ProductHero
        maxi="insurance"
        eyebrow="Travel insurance"
        icon={<ShieldCheck className="h-3.5 w-3.5" />}
        title={
          <>
            Travel abroad with <span className="text-accent-300">peace of mind</span>
          </>
        }
        sub="TripSafe plans insured by Aditya Birla Health Insurance, with 24/7 assistance wherever you are. No medical check-ups."
      >
        <InsuranceSearchForm initial={trip} />
      </ProductHero>
      <section className="container-page relative -mt-10">
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {why.map(({ icon: I, t, d }) => (
            <li key={t} className="rounded-2xl border border-ink-100 bg-white p-5 shadow-soft">
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-brand-50 text-brand-600">
                <I className="h-5 w-5" />
              </span>
              <h2 className="mt-3 font-bold text-ink-900">{t}</h2>
              <p className="mt-1 text-sm text-ink-500">{d}</p>
            </li>
          ))}
        </ul>
        <div className="mt-6 flex flex-col gap-4 rounded-3xl border border-ink-100 bg-white p-6 shadow-soft sm:flex-row sm:items-center">
          <div className="flex items-center gap-3 text-sm text-ink-600"><Smartphone className="h-5 w-5 text-brand-600" /> Free data eSIM in 72 countries</div>
          <div className="flex items-center gap-3 text-sm text-ink-600"><Headset className="h-5 w-5 text-brand-600" /> A dedicated team for claims support</div>
          <div className="flex items-center gap-3 text-sm text-ink-600"><ShieldCheck className="h-5 w-5 text-brand-600" /> IRDAI-registered insurer</div>
        </div>
      </section>
    </div>
  );
}
