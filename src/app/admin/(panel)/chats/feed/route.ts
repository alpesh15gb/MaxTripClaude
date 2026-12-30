// What the chat screens ask for every few seconds: one chat with ?id=, or else the list.
import { currentUser } from "@/lib/auth";
import { chatList, staffView } from "@/lib/livechat/service";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const headers = { "cache-control": "no-store" };
  const u = await currentUser();
  if (!u || u.role !== "ADMIN") return new Response("Unauthorized", { status: 401, headers });
  const q = new URL(req.url).searchParams;
  const id = q.get("id");
  if (!id) return Response.json(await chatList(q.get("show") === "all" ? "all" : "open"), { headers });
  const after = Number(q.get("after"));
  const view = await staffView(id, Number.isSafeInteger(after) && after > 0 ? after : 0);
  return view ? Response.json(view, { headers }) : new Response("Not found", { status: 404, headers });
}
