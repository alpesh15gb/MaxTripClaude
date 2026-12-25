import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/site/auth-card";
import { currentUser } from "@/lib/auth";
import { safeNext } from "@/lib/site/safe-next";
import { otpLoginEnabled } from "@/lib/otp-login";
import { LoginForm } from "./login-form";
import { OtpLoginForm } from "./otp-form";

export const metadata: Metadata = { title: "Log in", robots: { index: false, follow: true } };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; reset?: string }> }) {
  const { next, reset } = await searchParams;
  const safe = safeNext(next) ?? undefined;
  const user = await currentUser();
  if (user) redirect(safe ?? "/trips");
  return (
    <AuthCard title="Welcome back" sub="Log in to see your trips and book faster.">
      <LoginForm next={safe} notice={reset ? "Your password has been changed. Log in with the new one." : undefined} />
      {otpLoginEnabled() && <OtpLoginForm next={safe} />}
      <div className="mt-8 rounded-2xl bg-ink-50 p-4 text-xs text-ink-500">
        Booking for your company?{" "}
        <Link href="/corporate/login" className="font-bold text-brand-700 hover:underline">
          Use the corporate login
        </Link>
      </div>
    </AuthCard>
  );
}
