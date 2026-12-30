// The website chat, for the customer's browser. GET reads their chat; POST writes to it.
import { currentUser } from "@/lib/auth";
import { readText } from "@/lib/http-body";
import { dropChatCookie, readChatCookie, setChatCookie } from "@/lib/livechat/cookie";
import { askForPerson, currentChatSettings, customerSays, customerView, findChat, leaveContact, newToken, startChat, type ChatView, type Visitor } from "@/lib/livechat/service";
import { allow, callerAddress } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const headers = { "cache-control": "no-store" };
const json = (body: unknown, status = 200) => Response.json(body, { status, headers });
const EMPTY: ChatView = { status: "NONE", messages: [], askContact: false };
const HOUR = 3600_000;

async function visitor(): Promise<{ v: Visitor; admin: boolean }> {
  const u = await currentUser().catch(() => null);
  // An admin trying the chat out isn't a customer.
  if (!u || u.role === "ADMIN") return { v: {}, admin: u?.role === "ADMIN" };
  return { v: { userId: u.id, name: u.name, email: u.emailPending ? null : u.email, phone: u.phone }, admin: false };
}

export async function GET(req: Request) {
  const chat = await findChat(await readChatCookie());
  if (!chat) return json(EMPTY);
  const after = Number(new URL(req.url).searchParams.get("after"));
  return json(await customerView(chat, Number.isSafeInteger(after) && after > 0 ? after : 0));
}

export async function POST(req: Request) {
  // Another site's page can't send JSON here without the browser asking first.
  if (!req.headers.get("content-type")?.startsWith("application/json")) return json({ error: "Bad request" }, 415);
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(await readText(req, 16_000));
    if (!body || typeof body !== "object") throw new Error();
  } catch {
    return json({ error: "Bad request" }, 400);
  }
  const { v, admin } = await visitor();
  if (body.do === "end") {
    await dropChatCookie();
    return json(EMPTY);
  }
  if (!admin && !(await currentChatSettings()).on) return json({ error: "Chat isn't available right now." }, 503);

  const ip = (await callerAddress()) ?? "local";
  const slow = () => json({ error: "That's a lot of messages. Please wait a minute and try again, or call us." }, 429);
  if (!allow(`chat:${ip}`, 20, 60_000) || !allow(`chat-day:${ip}`, 400, 24 * HOUR)) return slow();

  let chat = await findChat(await readChatCookie());
  if (!chat) {
    if (body.do === "contact" || !allow(`chat-new:${ip}`, 10, HOUR)) return body.do === "contact" ? json(EMPTY) : slow();
    const token = newToken();
    chat = await startChat(token, v);
    await setChatCookie(token);
  }
  if (body.do === "say") await customerSays(chat, body.text, v, body.page);
  else if (body.do === "person") await askForPerson(chat.id, "customer");
  else if (body.do === "contact") {
    const error = await leaveContact(chat, { name: body.name, contact: body.contact });
    if (error) return json({ error }, 422);
  } else return json({ error: "Bad request" }, 400);
  const after = Number(body.after);
  return json(await customerView((await findChat(await readChatCookie())) ?? chat, Number.isSafeInteger(after) && after > 0 ? after : 0));
}
