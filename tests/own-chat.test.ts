import { createECDH, randomBytes } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { SignJWT } from "jose";
import { deriveKey } from "@/lib/secret";

const jar = vi.hoisted(() => new Map<string, string>());
const sent = vi.hoisted(() => ({ push: [] as { endpoint: string; body: { title: string; body: string; url: string } }[], fail: 0 }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (n: string) => (jar.get(n) ? { value: jar.get(n) } : undefined), set: (n: string, v: string) => void jar.set(n, v), delete: (n: string) => void jar.delete(n) }),
  headers: async () => new Headers({ "x-real-ip": "203.0.113.9" }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("web-push", async (orig) => {
  const real = await orig<typeof import("web-push")>();
  return {
    ...real,
    sendNotification: async (...a: Parameters<typeof real.sendNotification>) => {
      real.generateRequestDetails(a[0], a[1] as string, a[2]); // really encrypts and signs; only the sending is left out
      if (sent.fail) throw Object.assign(new Error("gone"), { statusCode: sent.fail });
      sent.push.push({ endpoint: a[0].endpoint, body: JSON.parse(String(a[1])) });
    },
  };
});

import { GET, POST } from "@/app/api/chat/route";
import { GET as feed } from "@/app/admin/(panel)/chats/feed/route";
import { GET as config } from "@/app/chat-config/route";
import { addPushDevice, replyToChat } from "@/lib/admin/actions/chats";
import { checkKeys } from "@/lib/api-keys/defs";
import { ownChatAllowedOn } from "@/lib/chat";
import { db } from "@/lib/db";
import { aiAnswer, systemPrompt, toMessages } from "@/lib/livechat/ai";
import { chatTopics, needsStaff, preparedAnswer, wantsPerson } from "@/lib/livechat/answers";
import { endpointOk, pushKeys } from "@/lib/livechat/push";
import { checkWaitingChats, handBack, hideCards } from "@/lib/livechat/service";
import { CHAT_KEYS, chatSettings, staffHours } from "@/lib/livechat/settings";
import { resetRateLimits } from "@/lib/rate-limit";
import { clearChats } from "@/lib/retention";

const set = (key: string, value: string) => db.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
const say = (body: object, type = "application/json") => POST(new Request("http://x/api/chat", { method: "POST", headers: { "content-type": type }, body: JSON.stringify(body) }));
const texts = async (r: Response) => ((await r.json()) as { messages: { from: string; text: string }[] }).messages.map((m) => `${m.from}: ${m.text}`);
let admin: { id: string };
const signIn = async (u: { id: string }, role: string) =>
  jar.set("mt_session", await new SignJWT({ uid: u.id, role, cv: 0, mfa: true }).setProtectedHeader({ alg: "HS256" }).setExpirationTime("1h").sign(deriveKey("session")));
const chat = async () => (await db.chatConversation.findMany({ orderBy: { createdAt: "desc" }, take: 1 }))[0];
const ecdh = createECDH("prime256v1");
const phone = { p256dh: ecdh.generateKeys("base64url"), auth: randomBytes(16).toString("base64url") };
const APPLE = "https://web.push.apple.com/abc";

beforeAll(async () => {
  await pushKeys();
  admin = await db.user.upsert({ where: { email: "chat-admin@example.com" }, create: { email: "chat-admin@example.com", name: "Priya Nair", role: "ADMIN" }, update: {} });
});
beforeEach(async () => {
  vi.useRealTimers();
  jar.clear();
  sent.push = [];
  sent.fail = 0;
  resetRateLimits();
  delete process.env.ANTHROPIC_API_KEY;
  await db.chatConversation.deleteMany();
  await db.pushDevice.deleteMany();
  await set(CHAT_KEYS.on, "yes");
  await set(CHAT_KEYS.from, "00:00");
  await set(CHAT_KEYS.to, "00:00");
  await db.pushDevice.create({ data: { userId: admin.id, endpoint: APPLE, ...phone, label: "iPhone" } });
});
afterAll(async () => {
  await db.setting.deleteMany({ where: { key: { startsWith: "chat." } } });
  await db.chatConversation.deleteMany();
  await db.pushDevice.deleteMany();
  await db.user.delete({ where: { id: admin.id } });
});

describe("prepared answers", () => {
  it.each([
    ["when will i get my refund", "refund"], ["How do I cancel?", "cancel"], ["change my flight date", "change"], ["how many kg baggage allowed", "baggage"], ["where is my ticket", "ticket"],
    ["web check-in", "checkin"], ["do you help with visa", "visa"], ["honeymoon package to bali", "tours"], ["what is your office address", "contact"], ["can I pay by UPI", "payment"], ["need gst invoice", "invoice"],
  ])("%s", async (q, id) => {
    const topics = await chatTopics();
    expect(preparedAnswer(q, topics)).toBe(topics.find((t) => t.id === id)!.text);
  });
  it("every suggestion the customer can tap has its own answer", async () => {
    const topics = await chatTopics();
    for (const t of topics) if (t.chip) {
      expect(wantsPerson(t.chip), t.chip).toBe(false);
      expect(preparedAnswer(t.chip, topics), t.chip).toBe(t.text);
    }
  });
  it("sends trouble and unknown questions to a person", async () => {
    const topics = await chatTopics();
    for (const q of ["payment failed but money deducted", "my booking MTABCD2345 is wrong", "refund not received", "can my dog fly", "मेरा टिकट"]) expect(preparedAnswer(q, topics), q).toBeNull();
    expect(needsStaff("how long do refunds take")).toBe(false);
  });
  it("knows when a person is asked for", () => {
    for (const q of ["talk to a person", "I want to speak to someone", "customer care", "agent please", "call me", "kisi se baat karni hai"]) expect(wantsPerson(q), q).toBe(true);
    for (const q of ["I want to talk about baggage", "chat", "travel insurance", "how to call the airline"]) expect(wantsPerson(q), q).toBe(false);
  });
});

describe("a chat", () => {
  it("answers, hands over, notifies staff once, and stays quiet while staff talk", async () => {
    expect((await texts(await say({ do: "say", text: "How do I cancel?" }))).map((t) => t.split(":")[0])).toEqual(["you", "assistant"]);
    expect(sent.push).toEqual([]);
    const r = await (await say({ do: "say", text: "I want to talk to a person" })).json();
    expect(r.status).toBe("WAITING");
    expect(sent.push).toHaveLength(1);
    expect(sent.push[0].body.url).toBe(`/admin/chats/${(await chat()).id}`);
    expect(sent.push[0].body.body).toBe("I want to talk to a person");
    await say({ do: "person" });
    expect(sent.push).toHaveLength(1);

    const cookie = jar.get("mt_chat")!;
    await signIn(admin, "ADMIN");
    expect((await replyToChat((await chat()).id, "Hi, this is Priya")).ok).toBe(true);
    jar.delete("mt_session");
    expect(jar.get("mt_chat")).toBe(cookie);
    const v = await (await GET(new Request("http://x/api/chat"))).json();
    expect(v.status).toBe("HUMAN");
    expect(v.messages.at(-1)).toMatchObject({ from: "staff", name: "Priya", text: "Hi, this is Priya" });

    // A question the assistant knows, but staff are talking.
    const after = await texts(await say({ do: "say", text: "How do I cancel?" }));
    expect(after.at(-1)).toBe("you: How do I cancel?");
    expect(sent.push).toHaveLength(2);
    await handBack((await chat()).id);
    expect((await texts(await say({ do: "say", text: "How do I cancel?" }))).at(-1)).toMatch(/^assistant/);
  });

  it("never shows staff-only notes to the customer", async () => {
    const all = await texts(await say({ do: "say", text: "can my dog fly" }));
    expect(all.join()).not.toMatch(/couldn't answer/);
    expect(await db.chatMessage.count({ where: { sender: "PRIVATE" } })).toBe(1);
  });

  it("belongs to one browser", async () => {
    await say({ do: "say", text: "How do I cancel?" });
    jar.set("mt_chat", "x".repeat(43));
    expect((await (await GET(new Request("http://x/api/chat"))).json()).messages).toEqual([]);
    expect(await chat()).not.toHaveProperty("token");
  });

  it("asks for a number after the wait, reminds staff once, and passes the number on", async () => {
    await say({ do: "person" });
    await db.chatConversation.updateMany({ data: { waitingSince: new Date(Date.now() - 4 * 60_000) } });
    expect((await (await GET(new Request("http://x/api/chat"))).json()).askContact).toBe(true);
    await checkWaitingChats();
    expect(sent.push).toHaveLength(2);
    expect((await say({ do: "contact", contact: "hello" })).status).toBe(422);
    const v = await (await say({ do: "contact", name: "Ravi", contact: "+91 98765 43210" })).json();
    expect(v.askContact).toBe(false);
    expect(await chat()).toMatchObject({ name: "Ravi", phone: "9876543210", status: "WAITING" });
  });

  it("leaves phones quiet outside staff hours and tells them when they open", async () => {
    const now = new Date(Date.now() + 330 * 60_000);
    const hour = (h: number) => `${String((now.getUTCHours() + h + 24) % 24).padStart(2, "0")}:00`;
    await set(CHAT_KEYS.from, hour(3));
    await set(CHAT_KEYS.to, hour(5));
    const v = await (await say({ do: "person" })).json();
    expect(v.askContact).toBe(true);
    await checkWaitingChats();
    expect(sent.push).toEqual([]);
    await set(CHAT_KEYS.from, "00:00");
    await set(CHAT_KEYS.to, "00:00");
    await checkWaitingChats();
    await checkWaitingChats();
    expect(sent.push).toHaveLength(1);
  });

  it("asks for staff again when they have been gone for a while", async () => {
    await say({ do: "person" });
    await db.chatConversation.updateMany({ data: { status: "HUMAN", staffAt: new Date(Date.now() - 40 * 60_000) } });
    expect((await (await say({ do: "say", text: "still there?" })).json()).status).toBe("WAITING");
  });

  it("refuses what isn't JSON, too many messages, and everyone while it is off", async () => {
    expect((await say({ do: "say", text: "hi" }, "text/plain")).status).toBe(415);
    for (let i = 0; i < 20; i++) await say({ do: "say", text: "thanks" });
    expect((await say({ do: "say", text: "hi" })).status).toBe(429);
    resetRateLimits();
    await set(CHAT_KEYS.on, "no");
    jar.clear();
    expect((await say({ do: "say", text: "hi" })).status).toBe(503);
    expect(await (await config()).json()).toEqual({});
    await signIn(admin, "ADMIN");
    expect((await say({ do: "say", text: "hi" })).status).toBe(200);
    expect(await (await config()).json()).toMatchObject({ own: true, ai: false });
  });

  it("takes card numbers out, but not phone numbers or references", () => {
    expect(hideCards("card 4111 1111 1111 1111 ok")).toBe("card [card number removed] ok");
    expect(hideCards("call +91 98765 43210 ref 1234567890123")).toBe("call +91 98765 43210 ref 1234567890123");
  });

  it("is deleted with old enquiries", async () => {
    await say({ do: "say", text: "hello" });
    await db.chatConversation.updateMany({ data: { lastMessageAt: new Date(Date.now() - 40 * 86400_000) } });
    expect(await clearChats(30)).toBe(1);
    expect(await db.chatMessage.count()).toBe(0);
  });
});

describe("staff side", () => {
  it("only admins read chats, reply or add devices", async () => {
    await say({ do: "say", text: "hello" });
    const id = (await chat()).id;
    const customer = await db.user.create({ data: { email: `c${Date.now()}@example.com`, name: "C" } });
    for (const u of [null, customer]) {
      jar.clear();
      if (u) await signIn(u, "ADMIN"); // a forged role doesn't help: the account decides
      expect((await feed(new Request(`http://x/f?id=${id}`))).status).toBe(401);
      expect((await feed(new Request("http://x/f"))).status).toBe(401);
      expect((await replyToChat(id, "hi")).ok).toBe(false);
      expect((await addPushDevice({ endpoint: APPLE, keys: { p256dh: "a".repeat(87), auth: "a".repeat(22) }, label: "x" })).ok).toBe(false);
    }
    await db.user.delete({ where: { id: customer.id } });
  });

  it("sends notifications only to the browsers' own services", () => {
    expect(endpointOk(APPLE)).toBe(true);
    expect(endpointOk("https://fcm.googleapis.com/fcm/send/x")).toBe(true);
    for (const u of ["http://web.push.apple.com/x", "https://localhost/x", "https://evil-push.apple.com.example.com/x", "https://notfcm.googleapis.com.evil.com", "https://xfcm.googleapis.com/a", "https://web.push.apple.com:444/x", 5]) expect(endpointOk(u), String(u)).toBe(false);
  });

  it("forgets a phone that turned notifications off, and skips one whose password was reset", async () => {
    sent.fail = 410;
    await say({ do: "person" });
    expect(await db.pushDevice.count()).toBe(0);
    sent.fail = 0;
    await db.pushDevice.create({ data: { userId: admin.id, cv: 7, endpoint: APPLE, ...phone, label: "iPhone" } });
    jar.clear();
    await say({ do: "person" });
    expect(sent.push).toEqual([]);
  });

  it("keeps the notification key encrypted", async () => {
    const k = await pushKeys();
    expect(await pushKeys()).toEqual(k);
    expect((await db.setting.findUnique({ where: { key: "push.privateKey" } }))!.value).toMatch(/^enc1\./);
  });
});

describe("settings", () => {
  it("staff hours, also past midnight", () => {
    const at = (t: string) => new Date(`2026-12-30T${t}:00+05:30`);
    expect(staffHours({ from: "09:00", to: "21:00" }, at("08:59"))).toBe(false);
    expect(staffHours({ from: "09:00", to: "21:00" }, at("09:00"))).toBe(true);
    expect(staffHours({ from: "09:00", to: "21:00" }, at("21:00"))).toBe(false);
    expect(staffHours({ from: "20:00", to: "02:00" }, at("01:00"))).toBe(true);
    expect(chatSettings({})).toEqual({ on: false, from: "09:00", to: "21:00", wait: 3, aiPerDay: 300 });
    expect(chatSettings({ [CHAT_KEYS.wait]: "0", [CHAT_KEYS.from]: "9" })).toMatchObject({ wait: 3, from: "09:00" });
  });
  it("accepts only a Claude API key, never an admin one", () => {
    const key = (v: string) => checkKeys({ ANTHROPIC_API_KEY: { value: v } }).ok;
    expect(key("sk-ant-api03-" + "a".repeat(40))).toBe(true);
    expect(key("sk-ant-admin01-" + "a".repeat(40))).toBe(false);
    expect(key("sk-proj-" + "a".repeat(40))).toBe(false);
  });
  it("shows on bookings and checkout, not on payment, sign-in or admin", () => {
    for (const p of ["/", "/flights", "/trips", "/checkout/abc", "/booking/abc"]) expect(ownChatAllowedOn(p), p).toBe(true);
    for (const p of ["/pay/razorpay/x", "/login", "/admin", "/ops/chats", "/corporate", "/booking/abc/invoice"]) expect(ownChatAllowedOn(p), p).toBe(false);
  });
});

describe("Claude", () => {
  let server: Server;
  let reply: { status: number; body: object };
  let asked: { system: { text: string }[]; messages: { role: string; content: string }[]; model: string }[] = [];
  const answer = (o: object, stop = "end_turn") => ({ status: 200, body: { id: "m", type: "message", role: "assistant", model: "claude-haiku-5-5", stop_reason: stop, usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: "thinking", thinking: "", signature: "x" }, { type: "text", text: JSON.stringify(o) }] } });
  beforeAll(async () => {
    server = createServer((req, res) => {
      let b = "";
      req.on("data", (d) => (b += d)).on("end", () => {
        asked.push(JSON.parse(b));
        res.writeHead(reply.status, { "content-type": "application/json", "x-should-retry": "false" }).end(JSON.stringify(reply.body));
      });
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => {
    delete process.env.ANTHROPIC_BASE_URL;
    server.close();
  });
  beforeEach(async () => {
    asked = [];
    process.env.ANTHROPIC_API_KEY = "sk-ant-test";
    await db.counter.deleteMany({ where: { key: { startsWith: "chat-ai:" } } });
  });

  it("writes the answer, and hands over when it says so", async () => {
    reply = answer({ reply: "About 21 working days.", hand_over: false });
    expect((await texts(await say({ do: "say", text: "refund kitne din mein?" }))).at(-1)).toBe("assistant: About 21 working days.");
    expect(asked[0].model).toBe("claude-haiku-5-5");
    reply = answer({ reply: "A person will take over.", hand_over: true });
    expect((await (await say({ do: "say", text: "my booking is odd" })).json()).status).toBe("WAITING");
    expect(asked[1].messages.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
  });
  it("doesn't cost anything when a person is asked for", async () => {
    await say({ do: "say", text: "talk to a person" });
    expect(asked).toEqual([]);
  });
  it.each([[401, "authentication_error", "Invalid key"], [400, "invalid_request_error", "Your credit balance is too low"], [529, "overloaded_error", "busy"]])("falls back to the prepared answers on %s", async (status, type, message) => {
    reply = { status, body: { type: "error", error: { type, message } } };
    expect((await texts(await say({ do: "say", text: "How do I cancel?" }))).at(-1)).toMatch(/^assistant: Call/);
  });
  it("hands over on a refusal, and falls back on a cut-off answer", async () => {
    const topics = await chatTopics();
    const turns = [{ sender: "CUSTOMER", text: "x" }];
    reply = answer({ reply: "", hand_over: false }, "refusal");
    expect(await aiAnswer(turns, topics, 5)).toEqual({ text: "", handOver: true });
    reply = answer({ reply: "half", hand_over: false }, "max_tokens");
    expect(await aiAnswer(turns, topics, 5)).toBeNull();
  });
  it("stops at the daily limit", async () => {
    reply = answer({ reply: "ok", hand_over: false });
    const topics = await chatTopics();
    const turns = [{ sender: "CUSTOMER", text: "x" }];
    expect(await aiAnswer(turns, topics, 1)).not.toBeNull();
    expect(await aiAnswer(turns, topics, 1)).toBeNull();
    expect(asked).toHaveLength(1);
  });
  it("one address can't use up the day's answers with new chats", async () => {
    await set(CHAT_KEYS.aiPerDay, "6");
    reply = answer({ reply: "From Claude", hand_over: false });
    const answers: string[] = [];
    for (let i = 0; i < 3; i++) {
      jar.clear(); // a new chat each time
      answers.push((await texts(await say({ do: "say", text: "How do I cancel?" }))).at(-1)!);
    }
    await db.setting.deleteMany({ where: { key: CHAT_KEYS.aiPerDay } });
    expect(asked).toHaveLength(2); // a third of 6
    expect(answers.slice(0, 2)).toEqual(["assistant: From Claude", "assistant: From Claude"]);
    expect(answers[2]).toMatch(/^assistant: Call/); // still answered, from the prepared ones
  });
  it("gets the conversation from the customer's first message, without notes", async () => {
    expect(toMessages([{ sender: "BOT", text: "a" }, { sender: "NOTE", text: "n" }, { sender: "CUSTOMER", text: "b" }, { sender: "PRIVATE", text: "p" }, { sender: "STAFF", text: "c" }, { sender: "CUSTOMER", text: "d" }])).toEqual([
      { role: "user", content: "b" }, { role: "assistant", content: "c" }, { role: "user", content: "d" },
    ]);
    for (const t of await chatTopics()) expect(systemPrompt(await chatTopics())).toContain(t.text);
    // Everything on sale, so it doesn't tell anyone that we don't do visas or insurance.
    expect(systemPrompt([])).toContain("sells flights, hotels, cabs and travel insurance online, the travel desk arranges holiday packages and visa help on enquiry");
  });
});
