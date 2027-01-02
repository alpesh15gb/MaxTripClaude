// What the checkout form sends, checked before anything is stored or passed on to a supplier: known
// fields only, plain text of a sensible length, and real dates.
import { z } from "zod";
import { parseDay, toDay } from "@/lib/format";
import type { CheckoutInput } from "./types";

// eslint-disable-next-line no-control-regex
const oneLine = (s: string) => s.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ").trim();
const text = (max: number) => z.string().max(max * 2).transform(oneLine).pipe(z.string().max(max));
const opt = (max: number) => text(max).nullish().transform((s) => s || undefined);
const day = z
  .string()
  .nullish()
  .transform((s) => s?.trim() || undefined)
  .refine((s) => !s || (/^\d{4}-\d{2}-\d{2}$/.test(s) && toDay(parseDay(s)) === s));
const amount = z.number().finite().min(0).max(1_000_000);

const traveller = z.object({
  title: text(10),
  firstName: text(60),
  lastName: text(60),
  type: z.enum(["ADULT", "CHILD", "INFANT"]),
  dob: day,
  gender: opt(20),
  passportNo: opt(20).transform((s) => s?.toUpperCase()),
  passportExpiry: day,
  nationality: opt(40),
  pan: opt(10).transform((s) => s?.toUpperCase()),
  employeeId: opt(40),
});

const schema = z.object({
  // A hotel booking names every guest: up to 5 rooms of 4 adults and 3 children.
  travellers: z.array(traveller).min(1).max(45),
  contact: z.object({ name: text(100), email: text(120), phone: text(25) }),
  addons: z
    .array(z.object({ traveller: z.number().int().min(0).max(17), type: z.enum(["baggage", "meal", "seat"]), code: text(60), label: text(200).catch(""), amount: amount.catch(0), segmentId: opt(60) }))
    .max(200)
    .optional(),
  gst: z.object({ number: text(20), name: text(120).catch(""), email: text(120).catch(""), phone: text(25).catch(""), address: text(300).catch("") }).nullish(),
  cab: z.object({ flightNo: opt(12), request: opt(200) }).nullish().transform((c) => c ?? undefined),
  cover: z.object({ planId: text(60), shownPrice: amount.optional() }).nullish(),
});

/** The checked checkout form, or null when it isn't something our form could have sent. */
export function parseCheckout(raw: unknown): CheckoutInput | null {
  let value = raw;
  if (typeof raw === "string") {
    if (raw.length > 100_000) return null;
    try {
      value = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  const r = schema.safeParse(value);
  return r.success ? (r.data as CheckoutInput) : null;
}
