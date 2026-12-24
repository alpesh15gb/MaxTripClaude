"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "../audit";
import { assertAdmin, errMsg, refreshAdmin } from "../guard";
import { adminHref } from "@/lib/admin/path";

export type FormState = { ok?: boolean; message?: string; errors?: Record<string, string> } | null;
type R = { ok: boolean; message?: string } | null;

const toNum = (v: unknown) => (v === "" || v == null ? undefined : Number(String(v).replace(/[,₹\s]/g, "")));
const num = () => z.preprocess(toNum, z.number({ error: "Enter an amount" }).nonnegative("Must be 0 or more"));
const optNum = () => z.preprocess((v) => toNum(v) ?? null, z.number({ error: "Enter a number" }).nonnegative("Must be 0 or more").nullable());
const day = () => z.string({ error: "Pick a date" }).regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date");
const optDay = () => z.preprocess((v) => (v === "" || v == null ? null : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date").nullable());

const PromoSchema = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9]{3,20}$/, "3–20 letters or numbers, no spaces"),
    title: z.string().trim().min(3, "Give the offer a short headline").max(80),
    description: z.string().trim().max(240).optional(),
    discountType: z.enum(["PERCENT", "FLAT"]),
    value: num().pipe(z.number().positive("Enter a discount greater than 0")),
    maxDiscount: optNum(),
    minOrder: num(),
    products: z.array(z.enum(["FLIGHT", "HOTEL", "CAB", "INSURANCE"])).min(1, "Pick at least one product"),
    channel: z.enum(["ALL", "B2C", "CORPORATE"]),
    validFrom: day(),
    validTo: optDay(),
    usageLimit: optNum(),
    perUserLimit: num().pipe(z.number().int("Whole number").min(1, "At least 1")),
    firstBookingOnly: z.boolean(),
    showOnSite: z.boolean(),
    active: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (v.discountType === "PERCENT" && v.value > 90) ctx.addIssue({ code: "custom", path: ["value"], message: "Percent discounts can't exceed 90%" });
    if (v.validTo && v.validTo < v.validFrom) ctx.addIssue({ code: "custom", path: ["validTo"], message: "End date is before the start date" });
    if (v.usageLimit != null && !Number.isInteger(v.usageLimit)) ctx.addIssue({ code: "custom", path: ["usageLimit"], message: "Whole number" });
  });

function parse(fd: FormData) {
  return PromoSchema.safeParse({
    code: fd.get("code") ?? "",
    title: fd.get("title") ?? "",
    description: fd.get("description") || undefined,
    discountType: fd.get("discountType"),
    value: fd.get("value"),
    maxDiscount: fd.get("maxDiscount"),
    minOrder: fd.get("minOrder") || "0",
    products: fd.getAll("products").map(String),
    channel: fd.get("channel") ?? "ALL",
    validFrom: fd.get("validFrom") ?? "",
    validTo: fd.get("validTo"),
    usageLimit: fd.get("usageLimit"),
    perUserLimit: fd.get("perUserLimit") || "1",
    firstBookingOnly: fd.get("firstBookingOnly") === "on",
    showOnSite: fd.get("showOnSite") === "on",
    active: fd.get("active") === "on",
  });
}

export async function savePromoAction(_p: FormState, fd: FormData): Promise<FormState> {
  let id = String(fd.get("id") ?? "");
  try {
    const admin = await assertAdmin();
    const r = parse(fd);
    if (!r.success) {
      const errors: Record<string, string> = {};
      for (const i of r.error.issues) errors[String(i.path[0])] ??= i.message;
      return { ok: false, message: "Please fix the highlighted fields.", errors };
    }
    const v = r.data;
    const clash = await db.promoCode.findUnique({ where: { code: v.code } });
    if (clash && clash.id !== id) return { ok: false, message: "That code is already in use.", errors: { code: "Another promo already uses this code" } };
    const data = {
      code: v.code,
      title: v.title,
      description: v.description || null,
      discountType: v.discountType,
      value: v.value,
      maxDiscount: v.discountType === "PERCENT" ? v.maxDiscount : null,
      minOrder: v.minOrder,
      products: v.products.join(","),
      channel: v.channel,
      validFrom: new Date(`${v.validFrom}T00:00:00`),
      validTo: v.validTo ? new Date(`${v.validTo}T23:59:59`) : null,
      usageLimit: v.usageLimit,
      perUserLimit: v.perUserLimit,
      firstBookingOnly: v.firstBookingOnly,
      showOnSite: v.showOnSite,
      active: v.active,
    };
    await db.$transaction(async (tx) => {
      const old = id ? await tx.promoCode.findUniqueOrThrow({ where: { id } }) : null;
      if (id) await tx.promoCode.update({ where: { id }, data });
      else id = (await tx.promoCode.create({ data })).id;
      await audit(tx, admin, old ? "promo-edit" : "promo-add", `Promo ${v.code}`, old, data);
    });
    refreshAdmin("/admin/promos");
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
  redirect(adminHref(`/admin/promos?saved=${encodeURIComponent(String(fd.get("code") ?? "").toUpperCase())}`));
}

export async function togglePromoAction(_p: R, fd: FormData): Promise<R> {
  try {
    const admin = await assertAdmin();
    const id = String(fd.get("id"));
    const active = fd.get("active") === "1";
    const p = await db.$transaction(async (tx) => {
      const row = await tx.promoCode.update({ where: { id }, data: { active } });
      await audit(tx, admin, "promo-switch", `Promo ${row.code}`, null, { active });
      return row;
    });
    refreshAdmin("/admin/promos");
    return { ok: true, message: `${p.code} is now ${p.active ? "active" : "paused"}.` };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}

export async function deletePromoAction(_p: R, fd: FormData): Promise<R> {
  try {
    const admin = await assertAdmin();
    const id = String(fd.get("id"));
    const p = await db.$transaction(async (tx) => {
      const row = await tx.promoCode.delete({ where: { id } });
      await audit(tx, admin, "promo-delete", `Promo ${row.code}`, row, null);
      return row;
    });
    refreshAdmin("/admin/promos");
    if (!fd.get("back")) return { ok: true, message: `${p.code} deleted.` };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
  redirect(adminHref("/admin/promos"));
}
