import "server-only";
import { forCustomer } from "@/lib/site/customer-text";
import nodemailer, { type Transporter } from "nodemailer";
import { db } from "@/lib/db";
import { fmtDate, money } from "@/lib/format";
import { BRAND } from "@/lib/brand";
import { isEmailAddress } from "@/lib/email-address";
import { getSettings } from "@/lib/pricing";

// Transactional email. Set SMTP_URL (e.g. smtps://user:pass@smtp.example.com:465) and MAIL_FROM to switch it on.
// Without SMTP_URL nothing is sent and the UI never claims that an email went out.
export const emailEnabled = () => !!process.env.SMTP_URL;

let transport: Transporter | null = null;
function mailer() {
  if (!emailEnabled()) return null;
  transport ??= nodemailer.createTransport({ url: withTls(process.env.SMTP_URL!), name: greetingName(), ...PATIENCE });
  return transport;
}

/**
 * The name we greet the mail server with (EHLO): the site's own domain. Without it nodemailer uses the machine's
 * name, and in a container that has no domain, so it says "[127.0.0.1]". Google's relay can answer that with
 * "421-4.7.0 Try again later, closing connection. (EHLO)". Undefined (nodemailer's default) when there's no domain.
 */
export function greetingName() {
  try {
    const host = new URL(appUrl()).hostname;
    return /\.[a-z][a-z0-9-]*$/i.test(host) ? host : undefined;
  } catch {
    return undefined;
  }
}

/** People wait on some of these emails (the page after paying is one), so a mail server that hangs is given up on. */
const PATIENCE = { connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000 };

/** How sending went lately, for the admin dashboard. On globalThis because jobs and pages are bundled apart. */
export const mailHealth = ((globalThis as { __mtMail?: { failedAt?: Date; reason?: string } }).__mtMail ??= {});

/**
 * smtp:// starts unencrypted and only switches to TLS if the server offers it, which someone on the way can
 * hide. So TLS is required, except for a mail server on this machine. A relay inside a private network
 * that has no TLS needs "?requireTLS=false" on the address, on purpose.
 */
export function withTls(raw: string) {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return raw;
  }
  if (u.protocol !== "smtp:" || /^(localhost|127(\.\d+){3}|\[::1\])$/.test(u.hostname) || u.searchParams.has("requireTLS")) return raw;
  return `${raw}${raw.includes("?") ? "&" : "?"}requireTLS=true`;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
export const appUrl = () => (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");

/** Header text on one line, so a trip title or name can't add headers of its own. */
const oneLine = (s: string) => s.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ").trim();

/** Addresses from our own settings, which may list several: "a@x.in, Desk <b@x.in>". */
export const addressList = (s: string) => s.split(/[,;]/).map((a) => (a.match(/<([^>]*)>/)?.[1] ?? a).trim()).filter(Boolean);

/** Sends to one address. Only our own settings may name several (pass addressList). */
export async function sendMail(to: string | string[], subject: string, html: string, text: string, replyTo?: string) {
  const t = mailer();
  if (!t) return { sent: false as const, reason: "Email is not configured (SMTP_URL is empty)." };
  const list = Array.isArray(to) ? to.filter(isEmailAddress) : [to];
  if (!list.length || !list.every(isEmailAddress)) return { sent: false as const, reason: "The email address isn't valid." };
  // Replies go to the travel desk, not to the no-reply sender.
  const mail = { from: process.env.MAIL_FROM || "MaxTravel <no-reply@maxtravel.in>", replyTo: isEmailAddress(replyTo) ? replyTo : BRAND.email, to: list, subject: oneLine(subject), html, text };
  try {
    await t.sendMail(mail);
  } catch (e) {
    // One refused address says nothing about the mail server.
    if ((e as { code?: string }).code !== "EENVELOPE") Object.assign(mailHealth, { failedAt: new Date(), reason: (e as Error).message });
    throw e;
  }
  delete mailHealth.failedAt;
  return { sent: true as const };
}

const DOC: Record<string, string> = { FLIGHT: "e-ticket", HOTEL: "hotel voucher", CAB: "cab confirmation", INSURANCE: "policy" };

/** Booking confirmation with the key details and links to the booking page and invoice. */
export async function sendBookingConfirmation(bookingId: string) {
  const b = await db.booking.findUnique({ where: { id: bookingId } });
  if (!b?.contactEmail) return { sent: false as const, reason: "This booking has no contact email." };
  const s = await getSettings().catch(() => ({}) as Record<string, string>);
  const desk = s["brand.supportEmail"] || BRAND.email;
  const link = `${appUrl()}/booking/${b.id}`;
  const rows: [string, string][] = [
    ["Booking ref", b.ref],
    ...(b.pnr ? ([[b.product === "FLIGHT" ? "PNR" : "Confirmation no.", b.pnr]] as [string, string][]) : []),
    ["Trip", `${b.title}${b.travelDate ? ` · ${fmtDate(b.travelDate)}` : ""}`],
    ...(() => {
      const seats = (JSON.parse(b.addons || "[]") as { type: string; label: string }[]).filter((a) => a.type === "seat").map((a) => a.label.replace(/^Seat /, ""));
      return seats.length ? ([["Seats", seats.join(", ")]] as [string, string][]) : [];
    })(),
    ...(b.insuranceTotal > 0 && b.insurance
      ? ([[
          "Travel insurance",
          (() => {
            const c = JSON.parse(b.insurance!) as { plan: { name: string }; status: string; policies?: string };
            return `${c.plan.name} · ${c.status === "ISSUED" ? (c.policies ? `policy ${c.policies}` : "issued") : c.status === "FAILED" ? "not issued, amount refunded" : "being issued"}`;
          })(),
        ]] as [string, string][])
      : []),
    ["Amount paid", money(b.total)],
  ];
  const html = `<!doctype html><html><body style="margin:0;background:#f4f5fa;font-family:Arial,Helvetica,sans-serif;color:#1c1f33">
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px">
<table width="560" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="background:#4f2bd9;color:#fff;padding:24px 28px"><img src="${appUrl()}/brand/maxtravel-logo-white.png" width="180" height="32" alt="MaxTravel" style="display:block;border:0;height:32px;width:180px;font-size:20px;font-weight:bold;color:#ffffff">
<div style="font-size:15px;margin-top:8px">Your booking is confirmed</div></td></tr>
<tr><td style="padding:24px 28px"><p style="margin:0 0 16px">Hi ${esc(b.contactName ?? "there")}, here is your ${DOC[b.product]}.</p>
<table width="100%" cellpadding="8" cellspacing="0" style="border:1px solid #e6e8f0;border-radius:12px">
${rows.map(([k, v]) => `<tr><td style="color:#636a8a;font-size:13px">${esc(k)}</td><td style="font-weight:bold;font-size:14px;text-align:right">${esc(v)}</td></tr>`).join("")}
</table>
<p style="margin:20px 0"><a href="${link}" style="background:#4f2bd9;color:#fff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:bold;display:inline-block">View booking</a>
&nbsp; <a href="${link}/ticket" style="color:#4f2bd9">Print ${DOC[b.product]}</a> &nbsp; <a href="${link}/invoice" style="color:#4f2bd9">Download invoice</a></p>
<p style="color:#636a8a;font-size:12px;margin:0">Need help? Reply to this email or write to <a href="mailto:${esc(desk)}" style="color:#5b3df5">${esc(desk)}</a>, quoting ${esc(b.ref)}.</p></td></tr></table></td></tr></table></body></html>`;
  const text = `Your MaxTravel booking is confirmed.\n${rows.map(([k, v]) => `${k}: ${v}`).join("\n")}\nView booking: ${link}\nPrint ${DOC[b.product]}: ${link}/ticket\nInvoice: ${link}/invoice\nNeed help? Write to ${desk} quoting ${b.ref}.`;
  return sendMail(b.contactEmail, `Booking confirmed · ${b.ref} · ${b.title}`, html, text, desk);
}

/** The site's email frame around a heading, a few paragraphs and an optional button. */
export function mailLayout(heading: string, paragraphs: string[], button?: { label: string; href: string }, footer?: string) {
  const html = `<!doctype html><html><body style="margin:0;background:#f4f5fa;font-family:Arial,Helvetica,sans-serif;color:#1c1f33">
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px">
<table width="560" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="background:#4f2bd9;color:#fff;padding:24px 28px"><img src="${appUrl()}/brand/maxtravel-logo-white.png" width="180" height="32" alt="MaxTravel" style="display:block;border:0;height:32px;width:180px;font-size:20px;font-weight:bold;color:#ffffff">
<div style="font-size:15px;margin-top:8px">${esc(heading)}</div></td></tr>
<tr><td style="padding:24px 28px">${paragraphs.map((p) => `<p style="margin:0 0 14px;font-size:14px;line-height:1.5">${esc(p)}</p>`).join("")}
${button ? `<p style="margin:20px 0"><a href="${esc(button.href)}" style="background:#4f2bd9;color:#fff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:bold;display:inline-block">${esc(button.label)}</a></p>` : ""}
${footer ? `<p style="color:#636a8a;font-size:12px;margin:0">${esc(footer)}</p>` : ""}</td></tr></table></td></tr></table></body></html>`;
  const text = [heading, "", ...paragraphs, ...(button ? ["", `${button.label}: ${button.href}`] : []), ...(footer ? ["", footer] : [])].join("\n");
  return { html, text };
}

/** A short note to the booking's contact (cancellation, refund, change request), with a link to the booking. */
export async function sendBookingNote(bookingId: string, subject: string, heading: string, paragraphs: string[]) {
  const b = await db.booking.findUnique({ where: { id: bookingId } });
  if (!b?.contactEmail) return { sent: false as const, reason: "This booking has no contact email." };
  const s = await getSettings().catch(() => ({}) as Record<string, string>);
  const desk = s["brand.supportEmail"] || BRAND.email;
  const { html, text } = mailLayout(heading, [`Hi ${b.contactName ?? "there"},`, ...paragraphs.map((p) => forCustomer(p))], { label: "View booking", href: `${appUrl()}/booking/${b.id}` }, `Need help? Reply to this email or write to ${desk}, quoting ${b.ref}.`);
  return sendMail(b.contactEmail, `${subject} · ${b.ref}`, html, text, desk);
}
