// Shared layout for the Tour Packages and Visa pages: a short hero, the enquiry form, and what
// happens after it is sent.
import type { ReactNode } from "react";
import { Clock, Headset, Mail, MapPin, MessageCircle } from "lucide-react";
import { BRAND, altEmailFor, telHref } from "@/lib/brand";
import { getSettings } from "@/lib/pricing";
import { currentUser } from "@/lib/auth";
import { toDay } from "@/lib/format";
import { MaxiBanner } from "@/components/maxi";
import { EnquiryForm } from "./enquiry-form";

type SP = Promise<Record<string, string | string[] | undefined>>;

export async function EnquiryPage({
  kind,
  searchParams,
  eyebrow,
  icon,
  title,
  sub,
  steps,
  aside,
  below,
}: {
  kind: "TOUR" | "VISA";
  searchParams: SP;
  eyebrow: string;
  icon: ReactNode;
  title: ReactNode;
  sub: string;
  steps: { t: string; d: string }[];
  aside: ReactNode;
  /** Optional section under the form, such as holiday idea cards. */
  below?: ReactNode;
}) {
  const [sp, s, user] = await Promise.all([searchParams, getSettings().catch(() => ({}) as Record<string, string>), currentUser().catch(() => null)]);
  const d = typeof sp.d === "string" ? sp.d.slice(0, 60) : undefined;
  const n = typeof sp.n === "string" && /^([1-9]|1\d|20)$/.test(sp.n) ? sp.n : undefined;
  const phone = s["brand.supportPhone"] ?? BRAND.phone;
  const email = s["brand.supportEmail"] ?? BRAND.email;
  const alt = altEmailFor(email);
  return (
    <div className="min-h-dvh bg-ink-50 pb-20">
      <section className="hero-mesh relative overflow-hidden pb-28 pt-10 text-white sm:pt-14">
        <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-accent-500/20 blur-3xl" />
        <div className="container-page relative max-w-5xl">
          <MaxiBanner pose={kind === "TOUR" ? "trip" : "visa"} desktop="lg:-top-4 lg:h-40" />
          <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-bold uppercase tracking-[0.14em] text-accent-200 ring-1 ring-white/15">
            {icon}
            {eyebrow}
          </p>
          <h1 className="relative mt-4 max-w-2xl text-balance text-3xl font-extrabold tracking-tight sm:text-5xl">{title}</h1>
          <p className="mt-3 max-w-xl text-base text-white/75 sm:text-lg">{sub}</p>
        </div>
      </section>

      <div className="container-page relative -mt-20 grid max-w-5xl gap-6 lg:grid-cols-[1fr_340px]">
        <div id="enquiry" className="scroll-mt-24 self-start rounded-3xl border border-ink-100 bg-white p-5 shadow-lift sm:p-8">
          <EnquiryForm
            key={`${d ?? ""}|${n ?? ""}`}
            kind={kind}
            prefill={{ name: user?.name ?? undefined, email: user?.email ?? undefined, phone: user?.phone ?? undefined, topic: d, nights: n }}
            deskPhone={phone}
            deskTel={telHref(phone)}
            today={toDay(new Date())}
          />
        </div>

        <aside className="space-y-5">
          <div className="rounded-2xl border border-ink-100 bg-white p-5 shadow-soft">
            <h2 className="text-base font-extrabold text-ink-900">What happens next</h2>
            <ol className="mt-4 space-y-4">
              {steps.map((st, i) => (
                <li key={st.t} className="flex gap-3">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand-50 text-xs font-extrabold text-brand-700">{i + 1}</span>
                  <span>
                    <span className="block text-sm font-bold text-ink-900">{st.t}</span>
                    <span className="block text-sm text-ink-500">{st.d}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
          {aside}
          <div className="rounded-2xl border border-ink-100 bg-white p-5 text-sm shadow-soft">
            <p className="flex items-center gap-2 font-bold text-ink-900">
              <Headset className="h-4 w-4 text-brand-600" aria-hidden /> Talk to our travel desk
            </p>
            <a href={telHref(phone)} className="mt-2 block text-lg font-extrabold text-brand-700 hover:underline">
              {phone}
            </a>
            <p className="mt-2 flex items-start gap-2 text-ink-500">
              <Mail className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span className="min-w-0 break-all">
                <a href={`mailto:${email}`} className="font-semibold text-ink-700 hover:text-brand-700">{email}</a>
                {alt && <>{" · "}<a href={`mailto:${alt}`} className="hover:text-brand-700">{alt}</a></>}
              </span>
            </p>
            <p className="mt-1 flex items-center gap-2 text-ink-500">
              <Clock className="h-4 w-4" aria-hidden /> {BRAND.hours}
            </p>
            <p className="mt-1 flex items-start gap-2 text-ink-500">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {BRAND.address.join(", ")}
            </p>
            <p className="mt-1 flex items-center gap-2 text-ink-500">
              <MessageCircle className="h-4 w-4" aria-hidden /> Walk-ins welcome
            </p>
          </div>
        </aside>
      </div>
      {below && <div className="container-page mt-12 max-w-5xl">{below}</div>}
    </div>
  );
}
