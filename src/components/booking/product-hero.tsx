// Dark hero used on search landing pages (no search yet): headline, the product's search form, trust points.
import type { ReactNode } from "react";
import { BadgeCheck, Headset, ShieldCheck, Zap } from "lucide-react";
import { MaxiBanner, type MaxiPose } from "@/components/maxi";

export function ProductHero({ eyebrow, title, sub, children, icon, maxi }: { eyebrow: string; title: ReactNode; sub: ReactNode; children: ReactNode; icon?: ReactNode; maxi?: MaxiPose }) {
  return (
    <section className="hero-mesh relative overflow-hidden pb-24 pt-10 text-white sm:pt-12">
      <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-accent-500/20 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -bottom-32 left-10 h-72 w-72 rounded-full bg-brand-400/25 blur-3xl" />
      <div className="container-page relative">
        {maxi && <MaxiBanner pose={maxi} />}
        <div className="relative max-w-2xl animate-fade-up">
          <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-bold uppercase tracking-[0.14em] text-accent-200 ring-1 ring-white/15">
            {icon}
            {eyebrow}
          </p>
          <h1 className="mt-4 text-balance text-3xl font-extrabold tracking-tight sm:text-4xl xl:text-5xl">{title}</h1>
          <p className="mt-3 max-w-xl text-base text-white/90 sm:text-lg">{sub}</p>
        </div>
        <div className="relative mt-6 sm:mt-7">{children}</div>
        <ul className="mt-8 grid grid-cols-2 gap-x-3 gap-y-2.5 text-[13px] leading-snug text-white/85 sm:flex sm:flex-wrap sm:gap-6 sm:text-sm">
          <li className="flex items-start gap-2"><BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-accent-300" aria-hidden /> No hidden charges</li>
          <li className="flex items-start gap-2"><Zap className="mt-0.5 h-4 w-4 shrink-0 text-accent-300" aria-hidden /> Tickets by email</li>
          <li className="flex items-start gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-accent-300" aria-hidden /> Secure payments</li>
          <li className="flex items-start gap-2"><Headset className="mt-0.5 h-4 w-4 shrink-0 text-accent-300" aria-hidden /> Support 9 AM–9 PM daily</li>
        </ul>
      </div>
    </section>
  );
}

/** Thin results header that holds the compact search form. */
export function ResultsBar({ children }: { children: ReactNode }) {
  return (
    <div className="hero-mesh">
      <div className="container-page py-4 sm:py-5">{children}</div>
    </div>
  );
}
