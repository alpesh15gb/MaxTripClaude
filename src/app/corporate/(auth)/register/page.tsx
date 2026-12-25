import type { Metadata } from "next";
import { pageMetadata } from "@/lib/site/seo";
import Link from "next/link";
import { BadgeCheck, ClipboardCheck, FileText, Landmark, Scale } from "lucide-react";
import { Logo } from "@/components/logo";
import { emailEnabled } from "@/lib/email";
import { CorporateRegisterForm } from "@/components/corporate/register-form";

export const metadata: Metadata = pageMetadata({
  title: "Corporate travel booking for companies · MaxTravel Business",
  absoluteTitle: true,
  description: "Register your company for MaxTravel Business: travel policies, manager approvals, a company wallet or credit line, and a GST invoice for every booking.",
  path: "/corporate/register",
});

const PERKS = [
  { icon: Scale, t: "Travel policy built in" },
  { icon: ClipboardCheck, t: "Manager approvals" },
  { icon: FileText, t: "GST invoice on every booking" },
  { icon: Landmark, t: "One wallet or credit line" },
];

export default function CorporateRegisterPage() {
  return (
    <div className="min-h-dvh bg-ink-50">
      <header className="border-b border-ink-100 bg-white">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Logo suffix="Business" href="/corporate/login" />
          <p className="text-sm text-ink-500">
            <span className="hidden sm:inline">Already registered? </span>
            <Link href="/corporate/login" className="font-semibold text-brand-700 hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      </header>
      <div className="mx-auto grid max-w-5xl gap-8 px-4 py-8 sm:px-6 sm:py-12 lg:grid-cols-[1fr_300px]">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-brand-600">MaxTravel for Business</p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-ink-900">Register your company</h1>
          <p className="mt-2 text-ink-500">Takes about 3 minutes. We&apos;ll verify your details and switch your account on.</p>
          <div className="mt-7">
            <CorporateRegisterForm byEmail={emailEnabled()} />
          </div>
        </div>
        <aside className="hidden lg:block">
          <div className="sticky top-8 space-y-4">
            <div className="hero-mesh overflow-hidden rounded-3xl p-6 text-white">
              <p className="text-lg font-extrabold leading-snug">Business travel, sorted.</p>
              <ul className="mt-5 space-y-3.5">
                {PERKS.map((p) => (
                  <li key={p.t} className="flex items-center gap-3 text-sm text-white/85">
                    <span className="grid h-8 w-8 place-items-center rounded-lg bg-white/10 text-accent-300">
                      <p.icon className="h-4 w-4" />
                    </span>
                    {p.t}
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-2xl border border-ink-100 bg-white p-5 text-sm shadow-soft">
              <p className="flex items-center gap-2 font-bold text-ink-900">
                <BadgeCheck className="h-4 w-4 text-emerald-600" /> What you&apos;ll need
              </p>
              <ul className="mt-3 list-disc space-y-1.5 pl-5 text-ink-600">
                <li>Company GSTIN</li>
                <li>Registered address</li>
                <li>Your work email and mobile</li>
              </ul>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
