import "server-only";
// Tour package and visa enquiries: the Tour Packages and Visa pages send a short form, the travel
// desk calls back. Kept in the Enquiry table and listed in Admin > Enquiries; when email is set up
// (SMTP_URL) the desk gets an email and the customer gets an acknowledgement with the reference.
import { z } from "zod";
import { db } from "@/lib/db";
import { BRAND } from "@/lib/brand";
import { addressList, sendMail } from "@/lib/email";
import { alertDesk } from "@/lib/alerts";
import { allow } from "@/lib/rate-limit";
import { getSettings } from "@/lib/pricing";
import { fmtDate, money } from "@/lib/format";
import { CONSENT_NEEDED, consentStamp } from "@/lib/legal/version";

import { OFFER } from "@/lib/site/offer";
import { BUDGETS, HOTEL_TYPES, VISA_PURPOSES, isAbroad } from "@/lib/enquiry-options";
export { ENQUIRY_STATUSES, ENQUIRY_STATUS_LABEL, type EnquiryStatus } from "@/lib/enquiry-options";

const name = z.string().trim().min(2, "Enter your name").max(80);
const phone = z
  .string()
  .transform((s) => s.replace(/\D/g, "").replace(/^91(?=\d{10}$)/, ""))
  .refine((s) => /^[6-9]\d{9}$/.test(s), "Enter a valid 10-digit mobile number");
const email = z.string().trim().toLowerCase().email("Enter a valid email address").max(120);
const optText = (max: number) => z.string().trim().max(max).optional().transform((s) => s || undefined);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date");
const count = (min: number, max: number) => z.coerce.number().int().min(min).max(max);

const consent = z.literal("on", { message: CONSENT_NEEDED });
const contact = { consent, name, phone, email, city: optText(60), notes: optText(1000) };

export const tourSchema = z
  .object({
    kind: z.literal("TOUR"),
    destination: z
      .string()
      .trim()
      .min(2, "Where would you like to go?")
      .max(80)
      .refine((d) => OFFER.international || !isAbroad(d), "We plan holidays within India at the moment. Please pick a place in India."),
    from: optText(60),
    date: day.optional().or(z.literal("").transform(() => undefined)),
    flexible: z.coerce.boolean().optional(),
    nights: count(1, 30),
    adults: count(1, 30),
    children: count(0, 10),
    budget: z.enum(BUDGETS).optional().or(z.literal("").transform(() => undefined)),
    hotel: z.enum(HOTEL_TYPES).optional().or(z.literal("").transform(() => undefined)),
    flights: z.coerce.boolean().optional(),
    ...contact,
  })
  .refine((v) => v.flexible || !!v.date, { path: ["date"], message: "Pick a date or tick “Dates are flexible”" });

export const visaSchema = z.object({
  kind: z.literal("VISA"),
  country: z.string().trim().min(2, "Which country is the visa for?").max(60),
  purpose: z.enum(VISA_PURPOSES),
  date: day.optional().or(z.literal("").transform(() => undefined)),
  travellers: count(1, 20),
  nationality: z.string().trim().min(2, "Which passport do you hold?").max(40),
  passport: z.enum(["yes", "no", "expiring"]).default("yes"),
  ...contact,
});

export type TourEnquiry = z.infer<typeof tourSchema>;
export type VisaEnquiry = z.infer<typeof visaSchema>;
/** A trip picked on the site that the desk books by hand. Everything but the contact details comes from the saved booking, never from the form. */
export const bookingSchema = z.object({
  kind: z.literal("BOOKING"),
  bookingId: z.string().min(1).max(60),
  bookingRef: z.string().min(1).max(20),
  product: z.string().max(20),
  trip: z.string().max(400),
  dates: z.string().max(400),
  price: z.number(),
  ...contact,
});
export type BookingEnquiry = z.infer<typeof bookingSchema>;
export type EnquiryInput = TourEnquiry | VisaEnquiry | BookingEnquiry;
type EnquiryKind = EnquiryInput["kind"];
export const ENQUIRY_KIND_LABEL: Record<string, string> = { TOUR: "Tour package", VISA: "Visa", BOOKING: "Booking" };

const REF_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const newRef = (kind: string) => `${kind === "VISA" ? "MV" : kind === "BOOKING" ? "MB" : "MP"}${Array.from({ length: 6 }, () => REF_CHARS[Math.floor(Math.random() * REF_CHARS.length)]).join("")}`;

/** One line for lists and emails. */
export function summarise(e: EnquiryInput) {
  if (e.kind === "BOOKING") return `${e.trip} · ${e.dates} · ${money(e.price)}`.slice(0, 300);
  if (e.kind === "TOUR") {
    const pax = `${e.adults} adult${e.adults > 1 ? "s" : ""}${e.children ? `, ${e.children} child${e.children > 1 ? "ren" : ""}` : ""}`;
    const when = e.date ? fmtDate(e.date) : "flexible dates";
    return `${e.destination} · ${e.nights} night${e.nights > 1 ? "s" : ""} · ${when} · ${pax}${e.budget ? ` · ${e.budget}` : ""}`;
  }
  return `${e.country} ${e.purpose.toLowerCase()} visa · ${e.travellers} traveller${e.travellers > 1 ? "s" : ""}${e.date ? ` · travelling ${fmtDate(e.date)}` : ""}`;
}

/** Field labels and values for the admin page and the email. */
export function detailRows(e: EnquiryInput): [string, string][] {
  if (e.kind === "BOOKING")
    return [
      ["Trip", e.trip],
      ["Details", e.dates],
      ["Price shown", `${money(e.price)} (not paid)`],
      ["Booking reference", e.bookingRef],
      ["Notes", e.notes ?? "—"],
    ];
  const yes = (b?: boolean) => (b ? "Yes" : "No");
  if (e.kind === "TOUR") {
    return [
      ["Destination", e.destination],
      ["Leaving from", e.from ?? "—"],
      ["Travel date", e.date ? `${fmtDate(e.date)}${e.flexible ? " (flexible)" : ""}` : "Flexible"],
      ["Nights", String(e.nights)],
      ["Travellers", `${e.adults} adult${e.adults > 1 ? "s" : ""}, ${e.children} child${e.children === 1 ? "" : "ren"}`],
      ["Budget per person", e.budget ?? "—"],
      ["Hotel", e.hotel ?? "—"],
      ["Include flights", yes(e.flights)],
      ["Notes", e.notes ?? "—"],
    ];
  }
  return [
    ["Country", e.country],
    ["Purpose", e.purpose],
    ["Travel date", e.date ? fmtDate(e.date) : "Not decided"],
    ["Travellers", String(e.travellers)],
    ["Nationality", e.nationality],
    ["Passport", e.passport === "yes" ? "Valid passport" : e.passport === "expiring" ? "Expires within 6 months" : "No passport yet"],
    ["Notes", e.notes ?? "—"],
  ];
}

/* ---- Abuse limits: a hidden field bots fill, and a few enquiries per visitor per hour ---- */
const HOUR = 3600_000;
export const allowEnquiry = (ip: string, now = Date.now()) => allow(`enquiry:${ip}`, 5, HOUR, now);
/** Enquiries one email address may be used for in a day, whoever sends them. */
const PER_EMAIL_DAY = 4;
/** Above this many in an hour it isn't customers any more: they are still saved, but no mail goes out. */
const MAIL_PER_HOUR = 60;
export const TOO_MANY_ENQUIRIES = "You've sent a few enquiries already. Please call us and we'll help straight away.";

export type EnquiryResult = { ok: true; ref: string; kind: EnquiryKind } | { ok: false; errors: Record<string, string>; message?: string };

export async function createEnquiry(raw: Record<string, unknown>, meta: { userId?: string | null; /** Asked only once the form is filled in right, so typing mistakes don't use up anyone's tries. */ allowed?: () => boolean }): Promise<EnquiryResult> {
  if (raw.kind === "VISA" && !OFFER.visa) return { ok: false, errors: {}, message: "We don't offer visa help at the moment." };
  const schema = raw.kind === "VISA" ? visaSchema : raw.kind === "BOOKING" ? bookingSchema : tourSchema;
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const i of parsed.error.issues) errors[String(i.path[0] ?? "form")] ??= i.message;
    return { ok: false, errors, message: "Please check the highlighted fields." };
  }
  if (meta.allowed && !meta.allowed()) return { ok: false, errors: {}, message: TOO_MANY_ENQUIRIES };
  const e = parsed.data as EnquiryInput;
  const { name: n, phone: p, email: m, city, consent: _agreed, ...rest } = e;
  // Counted in the database, so a new network address or a restart doesn't start again from zero.
  if ((await db.enquiry.count({ where: { email: m, createdAt: { gt: new Date(Date.now() - 24 * HOUR) } } })) >= PER_EMAIL_DAY) return { ok: false, errors: {}, message: TOO_MANY_ENQUIRIES };
  const lastHour = await db.enquiry.count({ where: { createdAt: { gt: new Date(Date.now() - HOUR) } } });
  const row = await db.enquiry.create({
    data: { ref: newRef(e.kind), kind: e.kind, name: n, phone: p, email: m, city, details: JSON.stringify(rest), summary: summarise(e), userId: meta.userId ?? undefined, ...consentStamp() },
  });
  if (lastHour >= MAIL_PER_HOUR) {
    await alertDesk("enquiry-flood", "Unusually many enquiries", [`More than ${MAIL_PER_HOUR} enquiries came in within an hour, so their emails are paused.`, "They are all listed in Admin > Enquiries."], { everyMinutes: 60 }).catch(() => {});
    return { ok: true, ref: row.ref, kind: e.kind };
  }
  await notify(row.ref, e);
  return { ok: true, ref: row.ref, kind: e.kind };
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const table = (rows: [string, string][]) =>
  `<table width="100%" cellpadding="8" cellspacing="0" style="border:1px solid #e6e8f0;border-radius:12px">${rows
    .map(([k, v]) => `<tr><td style="color:#636a8a;font-size:13px;vertical-align:top">${esc(k)}</td><td style="font-size:14px">${esc(v)}</td></tr>`)
    .join("")}</table>`;

async function notify(ref: string, e: EnquiryInput) {
  const s = await getSettings().catch(() => ({}) as Record<string, string>);
  const desk = process.env.ENQUIRY_NOTIFY_EMAIL || s["brand.supportEmail"] || BRAND.email;
  const phone = s["brand.supportPhone"] || BRAND.phone;
  const replyDesk = s["brand.supportEmail"] || BRAND.email;
  const what = ENQUIRY_KIND_LABEL[e.kind];
  const rows: [string, string][] = [["Reference", ref], ["Name", e.name], ["Mobile", `+91 ${e.phone}`], ["Email", e.email], ["City", e.city ?? "—"], ...detailRows(e)];
  const failed = (who: string) => (err: Error) => console.warn(`[enquiry] ${ref}: email to the ${who} failed:`, err.message);
  // Two separate emails: one that fails doesn't stop the other. The enquiry itself is saved and listed in admin.
  await sendMail(
    addressList(desk),
    `New ${what.toLowerCase()} enquiry ${ref} · ${e.name}`,
    `<div style="font-family:Arial,sans-serif;color:#1c1f33"><p><b>${esc(what)} enquiry ${esc(ref)}</b> from the website. Please call back.</p>${table(rows)}</div>`,
    `${what} enquiry ${ref}\n${rows.map(([k, v]) => `${k}: ${v}`).join("\n")}`,
    e.email, // so the desk can reply straight to the customer
  ).catch(failed("desk"));
  // Anyone can type any address into the form, so this mail carries nothing they wrote.
  await sendMail(
    e.email,
    `We've got your ${what.toLowerCase()} enquiry · ${ref}`,
    `<div style="font-family:Arial,sans-serif;color:#1c1f33"><p>Hello,</p><p>Thanks for your ${esc(what.toLowerCase())} enquiry with ${esc(BRAND.name)}. Our travel desk will call you on the number you gave, usually within a few working hours (${esc(BRAND.hours)}).</p><p>Your reference is <b>${esc(ref)}</b>. You can also call us on ${esc(phone)} or write to ${esc(replyDesk)}.</p><p style="color:#636a8a;font-size:13px">If you didn't ask us for this, you can ignore this email.</p></div>`,
    `Hello,\nThanks for your enquiry. Our travel desk will call you on the number you gave (${BRAND.hours}).\nReference: ${ref}\nCall us: ${phone}\nEmail us: ${replyDesk}`,
    replyDesk,
  ).catch(failed("customer"));
}
