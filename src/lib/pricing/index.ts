import "server-only";
import { cache } from "react";
import { db } from "@/lib/db";
import { markupFor, pickRule, type PricingContext } from "./engine";
import { BRAND, LEGACY_PLACEHOLDERS } from "@/lib/brand";

export * from "./engine";

export const SETTING_DEFAULTS: Record<string, string> = {
  "fee.FLIGHT": "199",
  "fee.HOTEL": "149",
  "fee.CAB": "49",
  "fee.INSURANCE": "0",
  "fee.corporate.FLIGHT": "99",
  "fee.corporate.HOTEL": "99",
  "gst.rate": "18",
  /** MaxTravel's own charge for cancelling a booking, on top of what the airline, hotel or operator keeps. */
  "fee.cancellation": "0",
  "brand.supportPhone": BRAND.phone,
  "brand.supportEmail": BRAND.email,
};

export async function getSettings() {
  const rows = await db.setting.findMany();
  const map = { ...SETTING_DEFAULTS };
  // Skip demo contact details saved before the real ones were known, so the defaults show through.
  for (const r of rows) if (!LEGACY_PLACEHOLDERS.has(r.value)) map[r.key] = r.value;
  return map;
}

export const activeRules = cache(async () => db.markupRule.findMany({ where: { active: true } }));

/** Customer price for a single item (used to show marked-up prices in search results). */
export async function sellPrice(net: number, ctx: PricingContext) {
  const rules = await activeRules();
  const rule = pickRule(rules, ctx);
  return { price: Math.round(net + markupFor(net, rule)), markup: markupFor(net, rule), ruleId: rule?.id };
}

/** Batch helper: avoids re-reading rules for every result row. */
export async function priceList<T>(items: T[], net: (i: T) => number, ctx: (i: T) => PricingContext) {
  const rules = await activeRules();
  return items.map((i) => {
    const n = net(i);
    const rule = pickRule(rules, ctx(i));
    return Math.round(n + markupFor(n, rule));
  });
}

export async function feeFor(product: string, channel: "B2C" | "CORPORATE") {
  const s = await getSettings();
  const fee = Number(channel === "CORPORATE" ? s[`fee.corporate.${product}`] ?? s[`fee.${product}`] : s[`fee.${product}`]) || 0;
  return { fee, gstRate: gstRateFrom(s["gst.rate"]) };
}

/** The GST rate from settings. 0 is a real rate; only a missing or unreadable value falls back to 18. */
export function gstRateFrom(v: string | undefined) {
  const n = v?.trim() ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n : 18;
}

/** One line for results pages so the convenience fee is never a surprise at checkout. */
export async function feeNote(product: string, channel: "B2C" | "CORPORATE") {
  const { fee } = await feeFor(product, channel);
  return fee > 0 ? `Includes taxes · ₹${fee.toLocaleString("en-IN")} + GST booking fee at checkout` : "Includes taxes · No convenience fee";
}
