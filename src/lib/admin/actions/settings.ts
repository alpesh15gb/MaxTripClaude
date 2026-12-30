"use server";
import { z } from "zod";
import { db } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { saveSettings } from "../audit";
import { REQUEST_ONLY, SALE_PRODUCTS, saleKey } from "@/lib/booking/sales";
import { assertAdmin, errMsg, refreshAdmin } from "../guard";
import { checkLegal } from "@/lib/legal/validate";
import { LEGAL_KEYS } from "@/lib/legal/seller";
import { RETENTION_KEYS } from "@/lib/legal/retention-days";

export type FormState = { ok?: boolean; message?: string; errors?: Record<string, string>; /** What was typed, so a mistake in one field doesn't clear the others. */ typed?: Record<string, string> } | null;

/** Which products customers pay for online. The rest take a request that the desk calls back about. */
export async function saveSalesAction(_p: FormState, fd: FormData): Promise<FormState> {
  try {
    const admin = await assertAdmin();
    const values = Object.fromEntries(SALE_PRODUCTS.map((p) => [saleKey(p), fd.get(p) === "on" ? null : REQUEST_ONLY]));
    await db.$transaction((tx) => saveSettings(tx, admin, "online-sales", "What we sell online", values));
    refreshAdmin("/admin/settings");
    return { ok: true, message: "Saved. It applies to customers straight away." };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}

const Schema = z.object({
  phone: z.string().trim().regex(/^\+?[0-9][0-9\s-]{8,17}$/, "Enter a phone number, e.g. +91 70950 18018"),
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
});

export async function saveBrandAction(_p: FormState, fd: FormData): Promise<FormState> {
  try {
    const admin = await assertAdmin();
    const r = Schema.safeParse({ phone: fd.get("supportPhone") ?? "", email: fd.get("supportEmail") ?? "" });
    if (!r.success) {
      const errors: Record<string, string> = {};
      for (const i of r.error.issues) errors[i.path[0] === "phone" ? "supportPhone" : "supportEmail"] ??= i.message;
      return { ok: false, errors };
    }
    await db.$transaction((tx) => saveSettings(tx, admin, "support-contact", "Support contact", { "brand.supportPhone": r.data.phone, "brand.supportEmail": r.data.email }));
    refreshAdmin("/admin/settings");
    return { ok: true, message: "Support contact saved. It shows on the site, emails and recovery messages." };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}

export async function saveLegalAction(_p: FormState, fd: FormData): Promise<FormState> {
  const typed = Object.fromEntries([...fd].filter((e): e is [string, string] => typeof e[1] === "string" && !e[0].startsWith("$")));
  try {
    const admin = await assertAdmin();
    const r = checkLegal(Object.fromEntries(fd.entries()));
    if (!r.ok) return { ok: false, errors: r.errors, message: "Nothing was saved. Please check the marked fields.", typed };
    const d = r.data;
    const values: Record<string, string> = {
      [LEGAL_KEYS.legalName]: d.legalName,
      [LEGAL_KEYS.gstin]: d.gstin,
      [LEGAL_KEYS.pan]: d.pan,
      [LEGAL_KEYS.cin]: d.cin,
      [LEGAL_KEYS.grievanceName]: d.grievanceName,
      [LEGAL_KEYS.grievanceEmail]: d.grievanceEmail,
      [LEGAL_KEYS.address]: d.address,
      [LEGAL_KEYS.grievanceTitle]: d.grievanceTitle,
      [LEGAL_KEYS.grievancePhone]: d.grievancePhone,
      [LEGAL_KEYS.grievanceHours]: d.grievanceHours,
      [RETENTION_KEYS.travellerIds]: d.travellerIdDays,
      [RETENTION_KEYS.enquiries]: d.enquiryDays,
      [LEGAL_KEYS.approved]: d.approved ? "yes" : "",
    };
    // An empty field removes the saved value, so the extra.env value (if any) shows through again.
    await db.$transaction((tx) => saveSettings(tx, admin, "company-details", "Company details", Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v || null]))));
    refreshAdmin("/admin/settings");
    revalidatePath("/", "layout");
    return { ok: true, message: "Company details saved. They show on invoices, the footer and the policy pages." };
  } catch (e) {
    return { ok: false, message: errMsg(e), typed };
  }
}

/** Sends one test email to the signed-in admin, so they can see that SMTP works. */
export async function sendTestEmailAction(_p: FormState, _fd: FormData): Promise<FormState> {
  try {
    const u = await assertAdmin();
    if (!u.email) return { ok: false, message: "Your admin account has no email address." };
    const { sendMail, mailLayout, emailEnabled } = await import("@/lib/email");
    if (!emailEnabled()) return { ok: false, message: "Email is off: SMTP_URL isn't set on the server yet." };
    const { html, text } = mailLayout("Test email", ["This is a test from MaxTravel admin Settings. If you can read it, booking emails will reach customers too."]);
    const r = await sendMail(u.email, "MaxTravel test email", html, text);
    return r.sent ? { ok: true, message: `Test email sent to ${u.email}. Check the inbox and spam folder.` } : { ok: false, message: r.reason };
  } catch (e) {
    return { ok: false, message: `The mail server refused it: ${errMsg(e)}` };
  }
}
