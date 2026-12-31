import { OFFER } from "@/lib/site/offer";
import { BadgeCheck, ClipboardCheck, FileText, Landmark, Scale } from "lucide-react";
import { Logo } from "@/components/logo";

const POINTS = [
  { icon: Scale, title: "Policy control", body: "Set cabin, fare and hotel limits once. Every booking is checked automatically." },
  { icon: ClipboardCheck, title: "Approvals that move", body: "Out-of-policy trips go to the right manager, who approves in one click." },
  { icon: FileText, title: "GST invoices", body: "An invoice for every booking, with your GSTIN on it." },
  { icon: Landmark, title: "Consolidated billing", body: "One prepaid wallet or credit line for the whole company. No personal cards." },
];

export function MarketingPanel() {
  return (
    <div className="hero-mesh relative hidden overflow-hidden lg:flex lg:flex-col lg:justify-between lg:p-12 xl:p-16">
      <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-brand-500/30 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -bottom-32 left-10 h-80 w-80 rounded-full bg-accent-500/20 blur-3xl" />
      <Logo light suffix="Business" href="/corporate/login" />
      <div className="relative max-w-lg">
        <p className="text-sm font-bold uppercase tracking-[0.16em] text-accent-300">MaxTravel for Business</p>
        <h1 className="mt-3 text-4xl font-extrabold leading-[1.1] tracking-tight text-white xl:text-5xl">Business travel, sorted.</h1>
        <p className="mt-4 text-lg text-white/70">{OFFER.insurance ? "Flights, hotels, cabs and insurance" : "Flights, hotels and cabs"} for your whole team — with your rules built in.</p>
        <ul className="mt-10 grid gap-5 sm:grid-cols-2">
          {POINTS.map((p) => (
            <li key={p.title} className="rounded-2xl border border-white/10 bg-white/[0.06] p-4 backdrop-blur-sm">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-white/10 text-accent-300">
                <p.icon className="h-5 w-5" />
              </span>
              <p className="mt-3 font-bold text-white">{p.title}</p>
              <p className="mt-1 text-sm leading-relaxed text-white/65">{p.body}</p>
            </li>
          ))}
        </ul>
      </div>
      <p className="relative flex items-center gap-2 text-sm text-white/60">
        <BadgeCheck className="h-4 w-4 text-emerald-300" /> Travel desk open 9 AM–9 PM daily
      </p>
    </div>
  );
}
