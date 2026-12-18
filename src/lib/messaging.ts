import "server-only";
import { db } from "@/lib/db";
import { fmtDate } from "@/lib/format";

// Text messages: one-time sign-in codes by SMS (MSG91), and booking confirmations by SMS and WhatsApp.
// Everything here is off until its keys are set, and nothing here ever throws into a booking.
//
// SMS (MSG91 Flow API). Indian SMS needs a DLT-registered sender and templates first.
//   SMS_PROVIDER=msg91, MSG91_AUTH_KEY, MSG91_SENDER_ID (optional, the template's sender is used otherwise)
//   MSG91_OTP_TEMPLATE_ID      template with the variable ##otp##
//   MSG91_BOOKING_TEMPLATE_ID  template with ##name##, ##ref## and ##trip##
//   SMS_PROVIDER=log prints messages to the server log instead (never in production).
// WhatsApp (Meta WhatsApp Cloud API), with an approved utility template whose body has {{1}} name, {{2}} ref, {{3}} trip:
//   WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_BOOKING_TEMPLATE, WHATSAPP_TEMPLATE_LANG (default en)

const provider = () => (process.env.SMS_PROVIDER || "").trim().toLowerCase();
const logOnly = () => provider() === "log" && process.env.NODE_ENV !== "production";

export const smsEnabled = () => logOnly() || (provider() === "msg91" && !!process.env.MSG91_AUTH_KEY);
export const whatsappEnabled = () => !!(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID && process.env.WHATSAPP_BOOKING_TEMPLATE);

/** A 10-digit Indian mobile number from whatever was typed (+91, 0 or spaces allowed), or null. */
export function indianMobile(raw: string | null | undefined): string | null {
  const d = String(raw ?? "").replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "");
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}

async function post(url: string, headers: Record<string, string>, body: unknown) {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
  const text = await res.text().catch(() => "");
  if (!res.ok || /"type"\s*:\s*"error"/.test(text)) throw new Error(`HTTP ${res.status} ${text.slice(0, 200)}`);
}

async function msg91Flow(templateId: string | undefined, mobile: string, vars: Record<string, string>) {
  if (!templateId) return { sent: false as const, reason: "no template" };
  if (logOnly()) {
    console.log(`[sms] to ${mobile} template ${templateId}`, vars);
    return { sent: true as const };
  }
  const sender = process.env.MSG91_SENDER_ID;
  await post(
    "https://control.msg91.com/api/v5/flow",
    { authkey: process.env.MSG91_AUTH_KEY! },
    { template_id: templateId, short_url: "0", ...(sender ? { sender } : {}), recipients: [{ mobiles: `91${mobile}`, ...vars }] },
  );
  return { sent: true as const };
}

/** Sends a sign-in code. Throws when the message could not be sent, so the caller can say so. */
export async function sendOtpSms(mobile: string, code: string) {
  if (!smsEnabled()) throw new Error("SMS is not set up");
  const r = await msg91Flow(process.env.MSG91_OTP_TEMPLATE_ID || (logOnly() ? "log" : undefined), mobile, { otp: code });
  if (!r.sent) throw new Error("No SMS template for sign-in codes");
}

/** SMS and WhatsApp confirmation for a booking, to its contact number. Never throws. */
export async function sendBookingMessages(bookingId: string) {
  const out: string[] = [];
  try {
    if (!smsEnabled() && !whatsappEnabled()) return out;
    const b = await db.booking.findUnique({ where: { id: bookingId } });
    const mobile = indianMobile(b?.contactPhone);
    if (!b || !mobile) return out;
    const name = (b.contactName || "Traveller").split(" ")[0].slice(0, 30);
    const trip = `${b.title}${b.travelDate ? `, ${fmtDate(b.travelDate)}` : ""}`.slice(0, 30);
    if (smsEnabled() && (process.env.MSG91_BOOKING_TEMPLATE_ID || logOnly())) {
      try {
        await msg91Flow(process.env.MSG91_BOOKING_TEMPLATE_ID || "log", mobile, { name, ref: b.ref, trip });
        out.push("sms");
      } catch (e) {
        console.error("booking SMS failed", e);
      }
    }
    if (whatsappEnabled()) {
      try {
        await post(
          `https://graph.facebook.com/v21.0/${encodeURIComponent(process.env.WHATSAPP_PHONE_NUMBER_ID!)}/messages`,
          { authorization: `Bearer ${process.env.WHATSAPP_TOKEN}` },
          {
            messaging_product: "whatsapp",
            to: `91${mobile}`,
            type: "template",
            template: {
              name: process.env.WHATSAPP_BOOKING_TEMPLATE,
              language: { code: process.env.WHATSAPP_TEMPLATE_LANG || "en" },
              components: [{ type: "body", parameters: [name, b.ref, trip].map((text) => ({ type: "text", text })) }],
            },
          },
        );
        out.push("whatsapp");
      } catch (e) {
        console.error("booking WhatsApp failed", e);
      }
    }
  } catch (e) {
    console.error("booking messages failed", e);
  }
  return out;
}
