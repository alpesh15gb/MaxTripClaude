"use server";
import { redirect } from "next/navigation";
import { adminHref } from "@/lib/admin/path";
import { createSession } from "@/lib/auth";
import { requestPasswordReset, resetPassword } from "@/lib/password-reset";

export type ResetState = { error?: string; sent?: boolean; email?: string } | undefined;

export async function forgotPasswordAction(_prev: ResetState, fd: FormData): Promise<ResetState> {
  const email = String(fd.get("email") ?? "");
  const r = await requestPasswordReset(email);
  return r.ok ? { sent: true, email: email.trim().toLowerCase() } : { error: r.error, email };
}

export async function resetPasswordAction(_prev: ResetState, fd: FormData): Promise<ResetState> {
  const token = String(fd.get("token") ?? "");
  const password = String(fd.get("password") ?? "");
  if (password !== String(fd.get("confirm") ?? "")) return { error: "The two passwords don't match." };
  const r = await resetPassword(token, password);
  if (!r.ok) return { error: r.error };
  // A new customer has just proved the mailbox is theirs, so there is nothing left to ask.
  if (r.purpose === "SIGNUP" && r.user.role === "CUSTOMER") {
    await createSession(r.user);
    redirect("/trips");
  }
  redirect(r.user.role === "ADMIN" ? adminHref("/admin/login") : r.user.role.startsWith("CORP") ? "/corporate/login?reset=1" : "/login?reset=1");
}
