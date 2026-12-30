import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { ChatConversation, ChatMessage } from "@prisma/client";
import { adminHref } from "@/lib/admin/path";
import { alertDesk } from "@/lib/alerts";
import { BRAND } from "@/lib/brand";
import { db } from "@/lib/db";
import { appUrl, emailEnabled, mailLayout, sendMail } from "@/lib/email";
import { getSettings } from "@/lib/pricing";
import { allow, allowAddress } from "@/lib/rate-limit";
import { aiAnswer, aiReady, pruneAiCounts } from "./ai";
import { chatTopics, preparedAnswer, wantsPerson } from "./answers";
import { pushToStaff } from "./push";
import { chatSettings, clockText, staffHours, type ChatSettings } from "./settings";

// The website chat. The assistant answers first (Claude, or prepared answers without an API key). When the customer
// asks for a person or the assistant can't help, staff phones are notified and the assistant stays quiet until staff
// hand the chat back.

export const MAX_TEXT = 1000;
/** A person's turn ends after this long without a word from staff: the next message counts as a new request. */
const STAFF_GONE_MS = 30 * 60_000;
const DAY = 24 * 3600_000;

export const currentChatSettings = async () => chatSettings(await getSettings());

export const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");
export const newToken = () => randomBytes(32).toString("base64url");
export const isToken = (t: string | undefined | null): t is string => !!t && /^[\w-]{43}$/.test(t);

export const findChat = (token: string | undefined | null) => (isToken(token) ? db.chatConversation.findUnique({ where: { tokenHash: hashToken(token) } }) : Promise.resolve(null));

/** Card numbers don't belong in a chat, so they are taken out before anything is stored or sent on. */
export function hideCards(text: string) {
  return text.replace(/\d(?:[ -]?\d){12,18}/g, (m) => {
    const d = m.replace(/\D/g, "");
    let sum = 0;
    for (let i = 0; i < d.length; i++) {
      let n = Number(d[d.length - 1 - i]);
      if (i % 2) n = n * 2 > 9 ? n * 2 - 9 : n * 2;
      sum += n;
    }
    return sum % 10 === 0 ? "[card number removed]" : m;
  });
}

const cleanText = (raw: unknown) => hideCards(String(raw ?? "").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").trim().slice(0, MAX_TEXT));

type NewMessage = { sender: "CUSTOMER" | "BOT" | "STAFF" | "NOTE" | "PRIVATE"; text: string; source?: string; name?: string };

async function add(conversationId: string, m: NewMessage) {
  const row = await db.chatMessage.create({ data: { conversationId, ...m } });
  // Staff see in the list and on their phones what the customer or staff last said, not the assistant's answer.
  if (m.sender !== "PRIVATE" && m.sender !== "NOTE")
    await db.chatConversation.update({ where: { id: conversationId }, data: { lastMessageAt: row.createdAt, ...(m.sender === "BOT" ? {} : { lastText: m.text.slice(0, 160) }) } });
  return row;
}

const who = (c: ChatConversation) => c.name || c.phone || c.email || "A customer";
const chatPath = (id: string) => adminHref(`/admin/chats/${id}`);
const lastWords = (c: ChatConversation) => (c.lastText ?? "").slice(0, 140);

async function tellStaff(c: ChatConversation, title: string, body: string) {
  const n = await pushToStaff({ title, body, url: chatPath(c.id), tag: `chat-${c.id}` });
  return n > 0;
}

const reachable = (c: ChatConversation) => !!(c.phone || c.email);

/** For when no phone could be notified, or nobody answered. What was said stays out of the email and the log. */
const mailDesk = (c: ChatConversation, subject: string, key: string) =>
  alertDesk(`chat-${key}:${c.id}`, subject, [
    reachable(c) ? `Reach them on ${[c.phone, c.email].filter(Boolean).join(" or ")}.` : "They haven't left a phone number or email.",
    `Open the chat: ${appUrl()}${chatPath(c.id)}`,
  ]);

/* ---------------- Asking for a person ---------------- */

/** Moves the chat to staff and tells them. Only the first of several requests at once does anything. */
export async function askForPerson(id: string, by: "customer" | "assistant") {
  const now = new Date();
  const moved = await db.chatConversation.updateMany({
    where: { id, status: { in: ["BOT", "CLOSED"] } },
    data: { status: "WAITING", waitingSince: now, notifiedAt: null, contactAskedAt: null, unread: { increment: 1 } },
  });
  if (!moved.count) return;
  await add(id, { sender: "PRIVATE", text: by === "customer" ? "The customer asked for a person." : "The assistant couldn't answer this and asked for a person." });
  await startWait(id);
}

async function startWait(id: string) {
  const s = await currentChatSettings();
  const c = await db.chatConversation.findUniqueOrThrow({ where: { id } });
  if (!staffHours(s)) {
    await add(id, { sender: "NOTE", text: `Our team is here from ${clockText(s.from)} to ${clockText(s.to)}, India time. ${reachable(c) ? "We have your contact details and will get back to you then." : "Leave your mobile number or email and we'll get back to you then."}` });
    await db.chatConversation.update({ where: { id }, data: { contactAskedAt: new Date() } });
    await mailDesk(c, `${who(c)} asked for a person in the chat while we were closed`, "closed");
    return;
  }
  await add(id, { sender: "NOTE", text: "We've told our team. Someone will reply here shortly." });
  await notifyWaiting(c);
}

async function notifyWaiting(c: ChatConversation) {
  const mine = await db.chatConversation.updateMany({ where: { id: c.id, status: "WAITING", notifiedAt: null }, data: { notifiedAt: new Date() } });
  if (!mine.count) return;
  if (!(await tellStaff(c, `${who(c)} wants to chat with a person`, lastWords(c)))) await mailDesk(c, `${who(c)} is waiting for a person in the website chat`, "waiting");
}

/** Nobody has answered for too long: apologise, ask how to reach the customer, and remind staff once. */
async function overdue(c: ChatConversation, s: ChatSettings) {
  if (c.status !== "WAITING" || !c.waitingSince || Date.now() - c.waitingSince.getTime() < s.wait * 60_000) return;
  const mine = await db.chatConversation.updateMany({ where: { id: c.id, status: "WAITING", contactAskedAt: null }, data: { contactAskedAt: new Date() } });
  if (!mine.count) return;
  await add(c.id, { sender: "NOTE", text: reachable(c) ? "Sorry for the wait. We have your contact details, so we'll get back to you even if you leave this page." : "Sorry for the wait. Leave your mobile number or email and we'll get back to you even if you leave this page." });
  await tellStaff(c, `${who(c)} is still waiting`, lastWords(c));
  await mailDesk(c, `${who(c)} has waited ${s.wait} minutes in the website chat`, "overdue");
}

/** Run by the background jobs: waits that began while we were closed, and customers who left while waiting. */
export async function checkWaitingChats() {
  const s = await currentChatSettings();
  const waiting = await db.chatConversation.findMany({ where: { status: "WAITING" }, orderBy: { waitingSince: "asc" }, take: 50 });
  if (staffHours(s)) for (const c of waiting) if (!c.notifiedAt) await notifyWaiting(c);
  for (const c of waiting) await overdue(c, s);
  await pruneAiCounts();
  return waiting.length;
}

/* ---------------- The customer's side ---------------- */

export interface Visitor {
  userId?: string | null;
  name?: string | null;
  email?: string | null;
  phone?: string | null;
}

export const startChat = (token: string, v: Visitor, page?: string) =>
  db.chatConversation.create({ data: { tokenHash: hashToken(token), userId: v.userId, name: v.name, email: v.email, phone: v.phone, page, visitorSeenAt: new Date() } });

const cleanPage = (p: unknown) => (typeof p === "string" && /^\/[\w\-/.]{0,200}$/.test(p) ? p : undefined);

/** Stores what the customer wrote and sees that somebody answers it. */
export async function customerSays(chat: ChatConversation, raw: unknown, v: Visitor, page?: unknown) {
  const text = cleanText(raw);
  if (!text) return;
  const now = new Date();
  const c = await db.chatConversation.update({
    where: { id: chat.id },
    data: {
      visitorSeenAt: now,
      page: cleanPage(page) ?? chat.page,
      // Signing in halfway through tells staff who this is. Details already given stay.
      ...(v.userId ? { userId: v.userId, name: chat.name ?? v.name, email: chat.email ?? v.email, phone: chat.phone ?? v.phone } : {}),
      ...(chat.status === "CLOSED" ? { status: "BOT" } : {}),
    },
  });
  const mine = await add(c.id, { sender: "CUSTOMER", text });

  if (c.status === "WAITING" || c.status === "HUMAN") {
    const gone = c.status === "HUMAN" && now.getTime() - (c.staffAt?.getTime() ?? 0) > STAFF_GONE_MS;
    if (gone) {
      const again = await db.chatConversation.updateMany({ where: { id: c.id, status: "HUMAN" }, data: { status: "WAITING", waitingSince: now, notifiedAt: null, contactAskedAt: null, unread: { increment: 1 } } });
      if (again.count) await startWait(c.id);
      return;
    }
    await db.chatConversation.update({ where: { id: c.id }, data: { unread: { increment: 1 } } });
    const s = await currentChatSettings();
    if (c.status === "HUMAN" || staffHours(s)) await tellStaff(c, who(c), text.slice(0, 140));
    return;
  }

  if (wantsPerson(text)) return askForPerson(c.id, "customer");
  const topics = await chatTopics();
  const s = await currentChatSettings();
  const turns = (await db.chatMessage.findMany({ where: { conversationId: c.id, id: { lte: mine.id }, sender: { in: ["CUSTOMER", "BOT", "STAFF"] } }, orderBy: { id: "desc" }, take: 20 })).reverse();
  // Neither one chat nor one address (a third of the allowance, as many phones can share an address) can use up the day's answers.
  const mayAsk = aiReady() && allow(`chat-ai:${c.id}`, 40, DAY) && (await allowAddress("chat-ai-from", Math.ceil(s.aiPerDay / 3), DAY));
  const ai = mayAsk ? await aiAnswer(turns, topics, s.aiPerDay) : null;
  // The same prepared answer twice in a row means it didn't help.
  const last = turns.findLast((t) => t.sender !== "CUSTOMER");
  const again = last?.sender === "BOT" ? last.text : null;
  const found = ai ? null : preparedAnswer(text, topics);
  const prepared = found === again ? null : found;

  // Meanwhile the customer may have written more (that message gets the answer) or asked for a person.
  const [fresh, newer] = await Promise.all([
    db.chatConversation.findUniqueOrThrow({ where: { id: c.id }, select: { status: true } }),
    db.chatMessage.count({ where: { conversationId: c.id, sender: "CUSTOMER", id: { gt: mine.id } } }),
  ]);
  if (fresh.status !== "BOT") return;
  if (newer) return;
  if (ai?.text) await add(c.id, { sender: "BOT", source: "AI", text: ai.text });
  if (prepared) await add(c.id, { sender: "BOT", source: "PREPARED", text: prepared });
  if (ai ? ai.handOver : !prepared) await askForPerson(c.id, "assistant");
}

/** The customer leaves a number or an email. Returns what is wrong with it, or null. */
export async function leaveContact(chat: ChatConversation, raw: { name?: unknown; contact?: unknown }): Promise<string | null> {
  const v = String(raw.contact ?? "").trim();
  const name = String(raw.name ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 80);
  const digits = v.replace(/[\s()-]/g, "");
  const phone = /^(?:\+?91|0)?[6-9]\d{9}$/.test(digits) ? digits.slice(-10) : /^\+[1-9]\d{7,14}$/.test(digits) ? digits : null;
  const email = !phone && v.length <= 120 && /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[a-z]{2,}$/i.test(v) ? v.toLowerCase() : null;
  if (!phone && !email) return "Enter a mobile number or an email address.";
  const c = await db.chatConversation.update({ where: { id: chat.id }, data: { ...(phone ? { phone } : { email }), ...(name ? { name } : {}), unread: { increment: 1 } } });
  await add(c.id, { sender: "NOTE", text: `Thank you${name ? `, ${name}` : ""}. We'll contact you on ${phone ?? email}.` });
  if (c.status === "WAITING") {
    if (staffHours(await currentChatSettings())) await tellStaff(c, `${who(c)} left their contact details`, phone ?? email!);
    await mailDesk(c, `${who(c)} left contact details in the website chat`, "contact");
  }
  return null;
}

export type ChatView = {
  status: string;
  messages: { id: number; from: "you" | "assistant" | "staff" | "note"; name?: string; text: string; at: string }[];
  askContact: boolean;
};

const FROM = { CUSTOMER: "you", BOT: "assistant", STAFF: "staff", NOTE: "note" } as const;
/** Messages are numbered when written but can appear a moment later, so each answer repeats the last few. */
const OVERLAP = 15;

export async function customerView(chat: ChatConversation, after = 0): Promise<ChatView> {
  await overdue(chat, await currentChatSettings());
  const now = Date.now();
  if (now - (chat.visitorSeenAt?.getTime() ?? 0) > 15_000) await db.chatConversation.updateMany({ where: { id: chat.id }, data: { visitorSeenAt: new Date(now) } });
  const [c, rows] = await Promise.all([
    db.chatConversation.findUniqueOrThrow({ where: { id: chat.id } }),
    db.chatMessage.findMany({ where: { conversationId: chat.id, sender: { not: "PRIVATE" }, id: { gt: Math.max(0, after - OVERLAP) } }, orderBy: { id: "desc" }, take: 200 }),
  ]);
  return {
    status: c.status,
    askContact: c.status === "WAITING" && !!c.contactAskedAt && !reachable(c),
    messages: rows.reverse().map((m) => ({ id: m.id, from: FROM[m.sender as keyof typeof FROM], name: m.name ?? undefined, text: m.text, at: m.createdAt.toISOString() })),
  };
}

/* ---------------- Staff's side ---------------- */

export interface StaffUser {
  id: string;
  name: string;
}

const firstName = (n: string) => n.trim().split(/\s+/)[0] || BRAND.name;

export async function staffSays(id: string, staff: StaffUser, raw: unknown): Promise<string> {
  const text = String(raw ?? "").trim().slice(0, 2000);
  if (!text) throw new Error("Write a message first");
  const c = await db.chatConversation.findUnique({ where: { id } });
  if (!c) throw new Error("This chat no longer exists");
  const now = new Date();
  // Before the message: from here on the assistant doesn't answer.
  await db.chatConversation.update({ where: { id }, data: { status: "HUMAN", staffId: staff.id, staffName: staff.name, staffAt: now, waitingSince: null, unread: 0 } });
  if (c.status !== "HUMAN" || c.staffId !== staff.id) await add(id, { sender: "NOTE", text: `${firstName(staff.name)} from ${BRAND.name} joined the chat.` });
  await add(id, { sender: "STAFF", name: firstName(staff.name), text });
  const left = now.getTime() - (c.visitorSeenAt?.getTime() ?? 0) > 2 * 60_000;
  if (!left) return "Sent";
  if (!c.email || !emailEnabled()) return c.phone ? "Sent, but the customer has left the page. Call them to be sure they see it." : "Sent, but the customer has left the page. They'll see it if they come back.";
  const { html, text: plain } = mailLayout("A reply to your chat", [`${firstName(staff.name)} from ${BRAND.name} wrote:`, text], { label: "Open the website", href: appUrl() });
  const r = await sendMail(c.email, `A reply to your chat with ${BRAND.name}`, html, plain).catch(() => ({ sent: false }));
  return r.sent ? `Sent. The customer has left the page, so we also emailed it to ${c.email}.` : "Sent, but the customer has left the page and the email didn't go out.";
}

export async function handBack(id: string) {
  const r = await db.chatConversation.updateMany({ where: { id, status: { in: ["WAITING", "HUMAN"] } }, data: { status: "BOT", waitingSince: null, unread: 0 } });
  if (r.count) await add(id, { sender: "NOTE", text: "Maxi, our automatic assistant, is answering again. You can ask for a person at any time." });
}

export async function closeChat(id: string) {
  const r = await db.chatConversation.updateMany({ where: { id, status: { not: "CLOSED" } }, data: { status: "CLOSED", waitingSince: null, unread: 0 } });
  if (r.count) await add(id, { sender: "NOTE", text: "This chat was closed. Write again whenever you need us." });
}

export type ChatRow = { id: string; who: string; status: string; lastText: string; at: string; waitingSince: string | null; unread: number; staffName: string | null; online: boolean };

const online = (c: { visitorSeenAt: Date | null }) => Date.now() - (c.visitorSeenAt?.getTime() ?? 0) < 60_000;

/** Waiting first (longest wait at the top), then the ones staff are in, then the rest by time. */
export async function chatList(show: "open" | "all" = "open"): Promise<ChatRow[]> {
  const [mine, rest] = await Promise.all([
    db.chatConversation.findMany({ where: { status: { in: ["WAITING", "HUMAN"] } }, orderBy: { lastMessageAt: "desc" }, take: 100 }),
    show === "all" ? db.chatConversation.findMany({ where: { status: { in: ["BOT", "CLOSED"] } }, orderBy: { lastMessageAt: "desc" }, take: 100 }) : [],
  ]);
  const waiting = mine.filter((c) => c.status === "WAITING").sort((a, b) => (a.waitingSince?.getTime() ?? 0) - (b.waitingSince?.getTime() ?? 0));
  return [...waiting, ...mine.filter((c) => c.status === "HUMAN"), ...rest].map((c) => ({
    id: c.id, who: c.name || c.phone || c.email || `Visitor ${c.id.slice(-4).toUpperCase()}`, status: c.status, lastText: c.lastText ?? "", at: c.lastMessageAt.toISOString(),
    waitingSince: c.waitingSince?.toISOString() ?? null, unread: c.unread, staffName: c.staffName, online: online(c),
  }));
}

export type StaffView = {
  chat: { id: string; who: string; status: string; name: string | null; email: string | null; phone: string | null; userId: string | null; page: string | null; online: boolean; seenAt: string | null; startedAt: string };
  messages: { id: number; sender: string; source: string | null; name: string | null; text: string; at: string }[];
};

export async function staffView(id: string, after = 0): Promise<StaffView | null> {
  const c = await db.chatConversation.findUnique({ where: { id } });
  if (!c) return null;
  // Staff are looking at it, so nothing in it is unread.
  if (c.unread) await db.chatConversation.updateMany({ where: { id, unread: c.unread }, data: { unread: 0 } });
  const rows: ChatMessage[] = await db.chatMessage.findMany({ where: { conversationId: id, id: { gt: Math.max(0, after - OVERLAP) } }, orderBy: { id: "desc" }, take: 500 });
  return {
    chat: {
      id: c.id, who: c.name || c.phone || c.email || `Visitor ${c.id.slice(-4).toUpperCase()}`, status: c.status, name: c.name, email: c.email, phone: c.phone, userId: c.userId, page: c.page,
      online: online(c), seenAt: c.visitorSeenAt?.toISOString() ?? null, startedAt: c.createdAt.toISOString(),
    },
    messages: rows.reverse().map((m) => ({ id: m.id, sender: m.sender, source: m.source, name: m.name, text: m.text, at: m.createdAt.toISOString() })),
  };
}
