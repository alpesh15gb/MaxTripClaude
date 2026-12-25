import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser, CORP_ROLES, type Role } from "@/lib/auth";
import { Logo } from "@/components/logo";
import { Alert } from "@/components/ui";
import { CorporateLoginForm } from "@/components/corporate/login-form";
import { MarketingPanel } from "../marketing";

export const metadata: Metadata = { title: { absolute: "Sign in · MaxTravel Business" }, robots: { index: false, follow: true } };

export default async function CorporateLoginPage({ searchParams }: { searchParams: Promise<{ reset?: string }> }) {
  const { reset } = await searchParams;
  const u = await currentUser();
  if (u && CORP_ROLES.includes(u.role as Role) && u.company?.status === "ACTIVE") redirect("/corporate");
  return (
    <div className="grid min-h-dvh bg-white lg:grid-cols-[1.05fr_1fr]">
      <MarketingPanel />
      <div className="flex flex-col px-5 py-8 sm:px-10">
        <div className="lg:hidden">
          <Logo suffix="Business" href="/corporate/login" />
        </div>
        <div className="mx-auto flex w-full max-w-[400px] flex-1 flex-col justify-center py-10">
          <h1 className="text-3xl font-extrabold tracking-tight text-ink-900">Welcome back</h1>
          <p className="mt-2 text-ink-500">Sign in to book trips, approve requests and manage your company&apos;s travel.</p>
          <div className="mt-8">
            {reset && <Alert tone="success" className="mb-4">Your password is saved. Sign in with it.</Alert>}
            <CorporateLoginForm />
          </div>
          <p className="mt-6 text-center text-sm text-ink-500">
            Forgot your password? <Link href="/forgot-password" className="font-bold text-brand-700 hover:underline">Reset it by email</Link>, or ask your company&apos;s travel admin.
          </p>
          <div className="mt-8 rounded-2xl border border-ink-100 bg-ink-50 p-4 text-sm">
            <p className="font-semibold text-ink-900">New to MaxTravel Business?</p>
            <p className="mt-0.5 text-ink-500">Open a company account in about 3 minutes. No setup fee.</p>
            <Link href="/corporate/register" className="mt-2 inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline">
              Register your company →
            </Link>
          </div>
        </div>
        <p className="text-center text-xs text-ink-400">
          Booking for yourself? <Link href="/" className="font-semibold text-ink-600 hover:underline">Go to MaxTravel.in</Link>
        </p>
      </div>
    </div>
  );
}
