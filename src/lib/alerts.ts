import "server-only";
import { db } from "@/lib/db";
import { adminHref } from "@/lib/admin/path";
import { BRAND } from "@/lib/brand";
import { addressList, sendMail } from "@/lib/email";

// Alerts for the travel desk: a failed or stuck booking, a refund the gateway rejected, a payment
// webhook error, a low TripJack wallet. Sent by email (ALERT_EMAIL, else the support email) and,
// if ALERT_WEBHOOK_URL is set, posted to a chat webhook (Slack, Google Chat or Discord style JSON).
// The same alert key is sent at most once per window, so a problem that repeats doesn't flood the inbox.

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

const oneLine = (s: string, max: number) => String(s).replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ").trim().slice(0, max);
/** Chat services read <...> as links and mentions. */
const chatText = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function alertRecipient() {
  return process.env.ALERT_EMAIL?.trim() || BRAND.email;
}

/**
 * Tells the desk about a problem. Returns false when the same key was already sent inside the window.
 * Never throws: an alert that can't be delivered is logged and the caller carries on.
 */
export async function alertDesk(key: string, rawSubject: string, rawLines: string[], opts: { everyMinutes?: number } = {}) {
  // Parts of these come from customers: each stays on its own line in the log, the email and the chat.
  const subject = oneLine(rawSubject, 200);
  const lines = rawLines.map((l) => oneLine(l, 1000));
  const every = (opts.everyMinutes ?? 60) * 60_000;
  const now = new Date();
  console.error(`[alert] ${subject} :: ${lines.join(" | ")}`);
  try {
    const prev = await db.alertLog.findUnique({ where: { key } });
    if (prev && now.getTime() - prev.at.getTime() < every) {
      await db.alertLog.update({ where: { key }, data: { count: { increment: 1 }, last: lines.join(" | ").slice(0, 500) } });
      return false;
    }
    await db.alertLog.upsert({
      where: { key },
      create: { key, at: now, last: lines.join(" | ").slice(0, 500) },
      update: { at: now, count: 1, last: lines.join(" | ").slice(0, 500) },
    });
  } catch (e) {
    console.error("[alert] could not record alert", (e as Error).message);
  }
  const app = (process.env.APP_URL || "").replace(/\/$/, "");
  const panel = app && app + adminHref("/admin");
  const text = `${subject}\n\n${lines.join("\n")}${panel ? `\n\nAdmin: ${panel}` : ""}`;
  await Promise.allSettled([
    sendMail(
      addressList(alertRecipient()),
      `[${BRAND.name} alert] ${subject}`,
      `<div style="font-family:Arial,sans-serif;color:#1c1f33"><p><b>${esc(subject)}</b></p>${lines.map((l) => `<p style="margin:4px 0">${esc(l)}</p>`).join("")}${panel ? `<p><a href="${esc(panel)}">Open admin</a></p>` : ""}</div>`,
      text,
    ).then((r) => {
      if (!r.sent) console.warn("[alert] email not sent:", r.reason);
    }),
    postWebhook(text),
  ]);
  return true;
}

async function postWebhook(raw: string) {
  const text = chatText(raw);
  const url = process.env.ALERT_WEBHOOK_URL?.trim();
  if (!url || !/^https:\/\//.test(url)) return;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 8000);
  try {
    // "text" is read by Slack and Google Chat; "content" by Discord.
    await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, content: text.slice(0, 1900), allowed_mentions: { parse: [] } }), signal: ctrl.signal });
  } catch (e) {
    console.warn("[alert] webhook failed", (e as Error).message);
  } finally {
    clearTimeout(t);
  }
}
