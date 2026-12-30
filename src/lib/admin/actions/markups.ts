"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { computeTotal, markupFor, pickRule, ruleMatches, type PricingContext } from "@/lib/pricing/engine";
import { getSettings, gstRateFrom } from "@/lib/pricing";
import { airportOf } from "@/lib/airports";
import { isDomestic } from "@/lib/providers/mock/data";
import { audit, saveSettings } from "../audit";
import { assertAdmin, errMsg, refreshAdmin } from "../guard";
import { FEE_KEYS } from "../constants";
import { adminHref } from "@/lib/admin/path";

export type FormState = { ok?: boolean; message?: string; errors?: Record<string, string> } | null;
type R = { ok: boolean; message?: string } | null;

const toNum = (v: unknown) => (v === "" || v == null ? undefined : Number(String(v).replace(/[,₹%\s]/g, "")));
const optNum = () => z.preprocess((v) => toNum(v) ?? null, z.number({ error: "Enter a number" }).nonnegative("Must be 0 or more").nullable());
const optStr = () => z.preprocess((v) => (v === "" || v == null ? null : String(v).trim().toUpperCase()), z.string().nullable());
const optAirport = () => optStr().refine((v) => v === null || !!airportOf(v), "Pick an airport from the list");

const RuleSchema = z
  .object({
    name: z.string().trim().min(3, "Give the rule a clear name").max(80),
    product: z.enum(["FLIGHT", "HOTEL", "CAB", "INSURANCE"]),
    channel: z.enum(["ALL", "B2C", "CORPORATE"]),
    companyId: z.preprocess((v) => (v ? String(v) : null), z.string().nullable()),
    airline: optStr(),
    origin: optAirport(),
    destination: optAirport(),
    cabin: optStr(),
    domestic: z.enum(["ANY", "DOMESTIC", "INTERNATIONAL"]),
    city: optStr(),
    minStars: z.preprocess((v) => toNum(v) ?? null, z.number().int().min(1).max(5).nullable()),
    markupType: z.enum(["PERCENT", "FLAT"]),
    value: z.preprocess(toNum, z.number({ error: "Required" }).nonnegative("Must be 0 or more")),
    minAmount: optNum(),
    maxAmount: optNum(),
    priority: z.preprocess((v) => toNum(v) ?? 0, z.number().int("Whole number").min(-100).max(100)),
    active: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (v.markupType === "PERCENT" && v.value > 50) ctx.addIssue({ code: "custom", path: ["value"], message: "Percent markups above 50% look like a typo" });
    if (v.minAmount != null && v.maxAmount != null && v.maxAmount < v.minAmount) ctx.addIssue({ code: "custom", path: ["maxAmount"], message: "Cap is lower than the floor" });
    if (v.origin && v.destination && v.origin === v.destination) ctx.addIssue({ code: "custom", path: ["destination"], message: "Same as origin" });
  });

export async function saveRuleAction(_p: FormState, fd: FormData): Promise<FormState> {
  const id = String(fd.get("id") ?? "");
  let product = "";
  try {
    const admin = await assertAdmin();
    const r = RuleSchema.safeParse({
      name: fd.get("name") ?? "",
      product: fd.get("product"),
      channel: fd.get("channel") ?? "ALL",
      companyId: fd.get("companyId"),
      airline: fd.get("airline"),
      origin: fd.get("origin"),
      destination: fd.get("destination"),
      cabin: fd.get("cabin"),
      domestic: fd.get("domestic") ?? "ANY",
      city: fd.get("city"),
      minStars: fd.get("minStars"),
      markupType: fd.get("markupType"),
      value: fd.get("value"),
      minAmount: fd.get("minAmount"),
      maxAmount: fd.get("maxAmount"),
      priority: fd.get("priority"),
      active: fd.get("active") === "on",
    });
    if (!r.success) {
      const errors: Record<string, string> = {};
      for (const i of r.error.issues) errors[String(i.path[0])] ??= i.message;
      return { ok: false, message: "Please fix the highlighted fields.", errors };
    }
    const v = r.data;
    product = v.product;
    const flight = v.product === "FLIGHT";
    const stay = v.product === "HOTEL";
    const data = {
      name: v.name,
      product: v.product,
      channel: v.companyId ? "CORPORATE" : v.channel,
      companyId: v.companyId,
      airline: flight ? v.airline : null,
      origin: flight ? v.origin : null,
      destination: flight ? v.destination : null,
      cabin: flight ? v.cabin : null,
      domestic: flight ? (v.domestic === "ANY" ? null : v.domestic === "DOMESTIC") : null,
      city: stay || v.product === "CAB" ? v.city : null,
      minStars: stay ? v.minStars : null,
      markupType: v.markupType,
      value: v.value,
      minAmount: v.minAmount,
      maxAmount: v.maxAmount,
      priority: v.priority,
      active: v.active,
    };
    await db.$transaction(async (tx) => {
      const old = id ? await tx.markupRule.findUniqueOrThrow({ where: { id } }) : null;
      if (id) await tx.markupRule.update({ where: { id }, data });
      else await tx.markupRule.create({ data });
      await audit(tx, admin, id ? "markup-edit" : "markup-add", `Rule "${v.name}"`, old, data);
    });
    refreshAdmin("/admin/markups");
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
  redirect(adminHref(`/admin/markups?product=${product}&saved=1`));
}

export async function toggleRuleAction(_p: R, fd: FormData): Promise<R> {
  try {
    const admin = await assertAdmin();
    const active = fd.get("active") === "1";
    const r = await db.$transaction(async (tx) => {
      const row = await tx.markupRule.update({ where: { id: String(fd.get("id")) }, data: { active } });
      await audit(tx, admin, "markup-switch", `Rule "${row.name}"`, null, { active });
      return row;
    });
    refreshAdmin("/admin/markups");
    return { ok: true, message: `“${r.name}” is now ${r.active ? "active" : "off"}.` };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}

export async function deleteRuleAction(_p: R, fd: FormData): Promise<R> {
  let product = "";
  try {
    const admin = await assertAdmin();
    const r = await db.$transaction(async (tx) => {
      const row = await tx.markupRule.delete({ where: { id: String(fd.get("id")) } });
      await audit(tx, admin, "markup-delete", `Rule "${row.name}"`, row, null);
      return row;
    });
    product = r.product;
    refreshAdmin("/admin/markups");
    if (!fd.get("back")) return { ok: true, message: `“${r.name}” deleted.` };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
  redirect(adminHref(`/admin/markups?product=${product}`));
}

export async function saveFeesAction(_p: FormState, fd: FormData): Promise<FormState> {
  try {
    const admin = await assertAdmin();
    const errors: Record<string, string> = {};
    const updates: [string, string][] = [];
    for (const { key } of FEE_KEYS) {
      const n = toNum(fd.get(key));
      if (n == null || !Number.isFinite(n) || n < 0 || n > 5000) errors[key] = "0 – 5,000";
      else updates.push([key, String(Math.round(n))]);
    }
    const gst = toNum(fd.get("gst.rate"));
    if (gst == null || !Number.isFinite(gst) || gst < 0 || gst > 28) errors["gst.rate"] = "0 – 28%";
    else updates.push(["gst.rate", String(gst)]);
    if (Object.keys(errors).length) return { ok: false, message: "Please fix the highlighted fees.", errors };
    await db.$transaction((tx) => saveSettings(tx, admin, "fees", "Fees and GST", Object.fromEntries(updates)));
    refreshAdmin("/admin/markups", "/admin/settings");
    return { ok: true, message: "Fees & GST saved. New prices apply to bookings started from now." };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}

export type TestResult =
  | {
      ok: true;
      net: number;
      rule: { id: string; name: string; type: string; value: number; minAmount: number | null; maxAmount: number | null } | null;
      candidates: number;
      markup: number;
      fee: number;
      gst: number;
      total: number;
      margin: number;
      /** What the search results show: the booking fee is only added at checkout. */
      searchPrice: number;
    }
  | { ok: false; message: string }
  | null;

/** "Test a price": which rule wins for this context, and what the customer pays. */
export async function testPriceAction(_p: TestResult, fd: FormData): Promise<TestResult> {
  try {
    await assertAdmin();
    const product = String(fd.get("product")) as PricingContext["product"];
    const channel = (String(fd.get("channel")) === "CORPORATE" ? "CORPORATE" : "B2C") as PricingContext["channel"];
    const net = toNum(fd.get("net"));
    if (!net || net <= 0) return { ok: false, message: "Enter the supplier's net price." };
    const s = (k: string) => (fd.get(k) ? String(fd.get(k)) : undefined);
    const origin = s("origin")?.trim().toUpperCase();
    const destination = s("destination")?.trim().toUpperCase();
    if (product === "FLIGHT" && [origin, destination].some((c) => c && !airportOf(c))) return { ok: false, message: "Pick both airports from the list." };
    const ctx: PricingContext = {
      product,
      channel,
      companyId: channel === "CORPORATE" ? s("companyId") ?? null : null,
      airline: s("airline"),
      origin,
      destination,
      cabin: s("cabin") ?? (product === "FLIGHT" ? "ECONOMY" : undefined),
      domestic: product === "FLIGHT" && origin && destination ? isDomestic(origin, destination) : undefined,
      city: s("city"),
      stars: s("stars") ? Number(s("stars")) : undefined,
    };
    const rules = await db.markupRule.findMany({ where: { active: true, product } });
    const rule = pickRule(rules, ctx);
    const markup = markupFor(net, rule);
    const settings = await getSettings();
    const feeKey = channel === "CORPORATE" ? `fee.corporate.${product}` : `fee.${product}`;
    const fee = Number(settings[feeKey] ?? settings[`fee.${product}`]) || 0;
    const gstRate = gstRateFrom(settings["gst.rate"]);
    const t = computeTotal({ supplierFare: net, markup, addonsTotal: 0, convenienceFee: fee, gstRate, discount: 0 });
    return {
      ok: true,
      net,
      rule: rule ? { id: rule.id, name: rule.name, type: rule.markupType, value: rule.value, minAmount: rule.minAmount, maxAmount: rule.maxAmount } : null,
      candidates: rules.filter((r) => ruleMatches(r, ctx)).length,
      markup,
      fee,
      gst: t.gstOnFee,
      total: t.total,
      margin: markup + fee,
      searchPrice: Math.round(net + markup * (1 + gstRate / 100)),
    };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}
