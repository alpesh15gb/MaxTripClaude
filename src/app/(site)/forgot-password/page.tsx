import type { Metadata } from "next";
import { AuthCard } from "@/components/site/auth-card";
import { ForgotForm } from "./forms";

export const metadata: Metadata = { title: "Forgot password", robots: { index: false } };

export default function ForgotPasswordPage() {
  return (
    <AuthCard title="Forgot your password?" sub="Enter your account email and we'll send you a link to choose a new one.">
      <ForgotForm />
    </AuthCard>
  );
}
