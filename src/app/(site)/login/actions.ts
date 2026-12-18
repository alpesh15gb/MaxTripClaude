"use server";
import { redirect } from "next/navigation";
import { createSession, CORP_ROLES, hashPassword, signInWithPassword, type Role } from "@/lib/auth";
import { db } from "@/lib/db";

export type AuthState = { error?: string; fields?: Record<string, string> } | undefined;

/** Only same-site relative paths are allowed as a post-login destination. */
function safeNext(v: FormDataEntryValue | null) {
  const s = typeof v === "string" ? v : "";
  return s.startsWith("/") && !s.startsWith("//") && !s.startsWith("/\\") ? s : null;
}

function homeFor(role: string) {
  if (role === "ADMIN") return "/admin";
  if (CORP_ROLES.includes(role as Role)) return "/corporate";
  return "/";
}

export async function loginAction(_prev: AuthState, fd: FormData): Promise<AuthState> {
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const password = String(fd.get("password") ?? "");
  if (!email || !password) return { error: "Enter your email and password.", fields: { email } };
  const r = await signInWithPassword(email, password);
  if (!r.user) return { error: r.error ?? "That email and password don't match. Please try again.", fields: { email } };
  const user = r.user;
  if (user.role === "ADMIN") return { error: "Admin accounts sign in on the admin page.", fields: { email } };
  await createSession({ uid: user.id, role: user.role as Role, cid: user.companyId });
  const next = safeNext(fd.get("next"));
  // Admin and corporate users land in their own area unless they were sent here from a specific page.
  redirect(next ?? homeFor(user.role));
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
  const exists = await db.user.findUnique({ where: { email } });
  if (exists) return { error: "An account with this email already exists. Log in instead.", fields };
  const user = await db.user.create({ data: { name, email, phone: mobile, passwordHash: await hashPassword(password), role: "CUSTOMER" } });
  await createSession({ uid: user.id, role: "CUSTOMER", cid: null });
  redirect(safeNext(fd.get("next")) ?? "/");
}
