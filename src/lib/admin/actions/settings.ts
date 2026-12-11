"use server";
import { z } from "zod";
import { db } from "@/lib/db";
import { assertAdmin, errMsg, refreshAdmin } from "../guard";

export type FormState = { ok?: boolean; message?: string; errors?: Record<string, string> } | null;

const Schema = z.object({
  phone: z.string().trim().regex(/^\+?[0-9][0-9\s-]{8,17}$/, "Enter a phone number, e.g. +91 80 4718 2200"),
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
});

export async function saveBrandAction(_p: FormState, fd: FormData): Promise<FormState> {
  try {
    await assertAdmin();
    const r = Schema.safeParse({ phone: fd.get("supportPhone") ?? "", email: fd.get("supportEmail") ?? "" });
    if (!r.success) {
      const errors: Record<string, string> = {};
      for (const i of r.error.issues) errors[i.path[0] === "phone" ? "supportPhone" : "supportEmail"] ??= i.message;
      return { ok: false, errors };
    }
    await db.$transaction([
      db.setting.upsert({ where: { key: "brand.supportPhone" }, create: { key: "brand.supportPhone", value: r.data.phone }, update: { value: r.data.phone } }),
      db.setting.upsert({ where: { key: "brand.supportEmail" }, create: { key: "brand.supportEmail", value: r.data.email }, update: { value: r.data.email } }),
    ]);
    refreshAdmin("/admin/settings");
    return { ok: true, message: "Support contact saved. It shows on the site, emails and recovery messages." };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}
