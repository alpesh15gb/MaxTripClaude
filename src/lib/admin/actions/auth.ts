"use server";
import { redirect } from "next/navigation";
import { authenticate, createSession } from "@/lib/auth";

export type LoginState = { error?: string; email?: string } | null;

export async function adminLoginAction(_prev: LoginState, fd: FormData): Promise<LoginState> {
  const email = String(fd.get("email") ?? "").trim();
  const password = String(fd.get("password") ?? "");
  const next = String(fd.get("next") ?? "");
  if (!email || !password) return { error: "Enter your email and password.", email };
  const user = await authenticate(email, password);
  if (!user) return { error: "That email and password don't match an account.", email };
  if (user.role !== "ADMIN") return { error: "This account doesn't have admin access. Use the customer or corporate sign-in instead.", email };
  await createSession({ uid: user.id, role: "ADMIN", cid: null });
  redirect(next.startsWith("/admin") && !next.startsWith("/admin/login") ? next : "/admin");
}
