"use server";
import { redirect } from "next/navigation";
import { createSession, CORP_ROLES, hashPassword, signInWithPassword, type Role } from "@/lib/auth";
import { signupLimit } from "@/lib/auth-throttle";
import { db } from "@/lib/db";
import { safeNext } from "@/lib/site/safe-next";

export type AuthState = { error?: string; fields?: Record<string, string> } | undefined;

export async function loginAction(_prev: AuthState, fd: FormData): Promise<AuthState> {
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const password = String(fd.get("password") ?? "");
  if (!email || !password) return { error: "Enter your email and password.", fields: { email } };
  const r = await signInWithPassword(email, password);
  if (!r.user) return { error: r.error ?? "That email and password don't match. Please try again.", fields: { email } };
  const user = r.user;
  if (user.role === "ADMIN") return { error: "Admin accounts sign in on the admin page.", fields: { email } };
  // The corporate page also checks that the company is active, so business accounts sign in there.
  if (CORP_ROLES.includes(user.role as Role)) return { error: "This is a business account. Please sign in on the corporate login page.", fields: { email } };
  await createSession(user);
  redirect(safeNext(fd.get("next")) ?? "/");
}

export async function signupAction(_prev: AuthState, fd: FormData): Promise<AuthState> {
  const name = String(fd.get("name") ?? "").trim().replace(/\s+/g, " ");
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const mobile = String(fd.get("mobile") ?? "").replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "");
  const password = String(fd.get("password") ?? "");
  const fields = { name, email, mobile };
  if (name.length < 2) return { error: "Enter your full name.", fields };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { error: "Enter a valid email address.", fields };
  if (!/^[6-9]\d{9}$/.test(mobile)) return { error: "Enter a valid 10-digit Indian mobile number.", fields };
  if (password.length < 8) return { error: "Use at least 8 characters for your password.", fields };
  const limited = await signupLimit();
  if (limited) return { error: limited, fields };
  const exists = await db.user.findUnique({ where: { email } });
  if (exists) return { error: "An account with this email already exists. Log in instead.", fields };
  const user = await db.user.create({ data: { name, email, phone: mobile, passwordHash: await hashPassword(password), role: "CUSTOMER" } });
  await createSession(user);
  redirect(safeNext(fd.get("next")) ?? "/");
}
