import type { Metadata } from "next";
import Link from "next/link";
import { AuthCard } from "@/components/site/auth-card";
import { Alert } from "@/components/ui";
import { findReset } from "@/lib/password-reset";
import { ResetForm } from "../forgot-password/forms";

export const metadata: Metadata = { title: "Choose a new password", robots: { index: false } };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams;
  const valid = await findReset(token);
  return (
    <AuthCard title={valid?.purpose === "SIGNUP" || valid?.purpose === "INVITE" ? "Choose your password" : "Choose a new password"} sub={valid?.purpose === "TEMP" ? "The password you used was temporary. Pick your own to carry on." : "Pick a password you don't use anywhere else."}>
      {valid ? (
        <ResetForm token={token} />
      ) : (
        <div className="space-y-4">
          <Alert tone="error">This link has expired or was already used.</Alert>
          <Link href="/forgot-password" className="inline-block text-sm font-bold text-brand-700 hover:underline">Ask for a new link</Link>
        </div>
      )}
    </AuthCard>
  );
}
