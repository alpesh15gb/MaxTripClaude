import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/site/auth-card";
import { currentUser } from "@/lib/auth";
import { emailEnabled } from "@/lib/email";
import { safeNext } from "@/lib/site/safe-next";
import { SignupForm } from "./signup-form";

export const metadata: Metadata = { title: "Create your account", robots: { index: false, follow: true } };

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const safe = safeNext(next) ?? undefined;
  if (await currentUser()) redirect(safe ?? "/trips");
  return (
    <AuthCard title="Create your account" sub="It takes 30 seconds. Your trips stay synced across devices.">
      <SignupForm next={safe} byEmail={emailEnabled()} />
    </AuthCard>
  );
}
