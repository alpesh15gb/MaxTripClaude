"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createSession, hashPassword, signInWithPassword, CORP_ROLES, type Role } from "@/lib/auth";
import { isTaken, temporaryPassword, unopened } from "@/lib/accounts";
import { afterReply } from "@/lib/after-reply";
import { alertDesk } from "@/lib/alerts";
import { signupLimit } from "@/lib/auth-throttle";
import { emailEnabled } from "@/lib/email";
import { mailWait, sendAlreadyRegistered, sendCompanyLink, tooManyLinks } from "@/lib/password-reset";
import { db } from "@/lib/db";
import { consentStamp } from "@/lib/legal/version";

export type LoginState = { error?: string; email?: string } | undefined;

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter your work email."),
  password: z.string().min(1, "Enter your password."),
});

export async function corporateLoginAction(_: LoginState, fd: FormData): Promise<LoginState> {
  const parsed = loginSchema.safeParse({ email: fd.get("email"), password: fd.get("password") });
  const email = String(fd.get("email") ?? "");
  if (!parsed.success) return { error: parsed.error.issues[0].message, email };
  const r = await signInWithPassword(parsed.data.email, parsed.data.password);
  if (!r.user) return { error: r.error ?? "That email and password don't match. Check them and try again.", email };
  const user = r.user;
  if (!CORP_ROLES.includes(user.role as Role) || !user.companyId) {
    return { error: "This account isn't linked to a company. Use the MaxTravel customer login instead, or ask your travel admin to add you.", email };
  }
  const company = await db.company.findUnique({ where: { id: user.companyId } });
  if (!company) return { error: "We couldn't find your company account. Please contact cs@maxtravel.in.", email };
  if (company.status === "PENDING") return { error: "Your company is being verified by MaxTravel. We'll email you once it's approved.", email };
  if (company.status !== "ACTIVE") return { error: "Your company's account is suspended. Please contact cs@maxtravel.in to restore access.", email };
  const temp = await temporaryPassword(user);
  if (temp) return "error" in temp ? { error: temp.error, email } : redirect(temp.path);
  await createSession(user);
  redirect("/corporate");
}

export type RegisterState =
  | { ok?: false; error?: string; fieldErrors?: Record<string, string>; values?: Record<string, string> }
  | { ok: true; company: string; email: string; /** They still have to open an emailed link. */ confirm: boolean }
  | undefined;

const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

const registerSchema = z
  .object({
    companyName: z.string().trim().min(2, "Enter your company's name.").max(120),
    legalName: z.string().trim().min(2, "Enter the registered legal name.").max(160),
    gstin: z.string().trim().toUpperCase().regex(GSTIN, "GSTIN should be 15 characters, e.g. 29ABCDE1234F1Z5."),
    address: z.string().trim().min(5, "Enter the registered address.").max(300),
    city: z.string().trim().min(2, "Enter the city.").max(80),
    state: z.string().trim().min(2, "Choose the state.").max(80),
    adminName: z.string().trim().min(2, "Enter your full name.").max(100),
    email: z.string().trim().toLowerCase().email("Enter a valid work email."),
    mobile: z
      .string()
      .transform((s) => s.replace(/\D/g, "").replace(/^91(?=\d{10}$)/, ""))
      .pipe(z.string().regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit mobile number.")),
    password: z.string().max(100),
    spend: z.enum(["", "UNDER_1L", "1L_5L", "5L_20L", "OVER_20L"], { message: "Choose a range, or leave it empty." }),
    billing: z.enum(["WALLET", "CREDIT"], { message: "Choose a billing preference." }),
    terms: z.literal("on", { message: "Please accept the terms to continue." }),
  });

export async function corporateRegisterAction(_: RegisterState, fd: FormData): Promise<RegisterState> {
  const raw = Object.fromEntries(["companyName", "legalName", "gstin", "address", "city", "state", "adminName", "email", "mobile", "password", "spend", "billing", "terms"].map((k) => [k, String(fd.get(k) ?? "")]));
  const values = { ...raw, password: "" };
  const parsed = registerSchema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) {
      const k = String(i.path[0] ?? "form");
      fieldErrors[k] ??= i.message;
    }
    return { error: "Please fix the highlighted fields.", fieldErrors, values };
  }
  const v = parsed.data;
  const byEmail = emailEnabled();
  if (!byEmail && v.password.length < 8) return { error: "Please fix the highlighted fields.", fieldErrors: { password: "Use at least 8 characters." }, values };
  const limited = await signupLimit();
  if (limited) return { error: limited, values };
  // Checked before anything is looked up or saved, so the page never says "check your email" when none goes out.
  const mins = byEmail ? await mailWait(v.email) : 0;
  if (mins) return { error: tooManyLinks(mins), values };
  // With email on, an address that already has an account gets the same answer as a new one, and an email.
  const existing = await db.user.findUnique({ where: { email: v.email }, include: { company: true } });
  // A registration nobody confirmed holds nothing: the address can be used for a new one.
  const reuse = !!existing && unopened(existing) && (!existing.company || existing.company.status === "PENDING");
  if (existing && !reuse && byEmail) {
    await afterReply("register-mail", async () => {
      if (existing.active) await (unopened(existing) ? sendCompanyLink(existing, existing.company!.name) : sendAlreadyRegistered(existing));
    });
    return { ok: true, company: v.companyName, email: v.email, confirm: true };
  }
  if (existing && !reuse) {
    return { error: "An account already exists with this email.", fieldErrors: { email: "This email is already registered. Try logging in." }, values };
  }
  if (await db.company.findFirst({ where: { gstin: v.gstin, OR: [{ status: { not: "PENDING" } }, { users: { some: { emailPending: false } } }] } })) {
    return { error: "This GSTIN is already registered with MaxTravel Business.", fieldErrors: { gstin: "Already registered. Ask your company's travel admin to add you." }, values };
  }
  const passwordHash = byEmail ? null : await hashPassword(v.password);
  const register = () => db.$transaction(async (tx) => {
    const company = await tx.company.create({
      data: {
        name: v.companyName,
        legalName: v.legalName,
        gstin: v.gstin,
        pan: v.gstin.slice(2, 12), // a GSTIN contains the PAN, so the form doesn't ask for it
        address: v.address,
        city: v.city,
        state: v.state,
        contactEmail: v.email,
        contactPhone: v.mobile,
        status: "PENDING",
        billingMode: v.billing,
        walletBalance: 0,
        creditLimit: 0,
      },
    });
    await tx.travelPolicy.create({ data: { companyId: company.id } });
    const admin = { name: v.adminName, phone: v.mobile, role: "CORP_ADMIN", companyId: company.id, passwordHash, emailPending: true, ...consentStamp() };
    const user = existing ? await tx.user.update({ where: { id: existing.id }, data: admin }) : await tx.user.create({ data: { ...admin, email: v.email } });
    // Sign-up answers with no column of their own, for MaxTravel's verification team.
    await tx.setting.create({
      data: { key: `corp.signup.${company.id}`, value: JSON.stringify({ expectedMonthlySpend: v.spend || undefined, billingPreference: v.billing, submittedAt: new Date().toISOString() }) },
    });
    return user;
  });
  let user;
  try {
    user = await register();
  } catch (e) {
    if (isTaken(e)) return { error: "We've just received this registration. Please don't send it twice.", values };
    throw e;
  }
  await afterReply("register-desk", () =>
    alertDesk(`company-new:${user.companyId}`, `New company registered: ${v.companyName}`, [`${v.companyName} (GSTIN ${v.gstin}, ${v.city}) asked for a business account. Contact: ${v.adminName}, +91 ${v.mobile}, ${v.email}.`, "Check the details and approve it in Admin > Companies."]),
  );
  if (byEmail) await afterReply("register-mail", () => sendCompanyLink(user, v.companyName, true));
  return { ok: true, company: v.companyName, email: v.email, confirm: byEmail };
}
