import { currentUser } from "@/lib/auth";
import { chatConfig } from "@/lib/chat";
import { chatTopics } from "@/lib/livechat/answers";
import { aiReady } from "@/lib/livechat/ai";
import { currentChatSettings } from "@/lib/livechat/service";

// Which chat the button opens: our own once it is on in admin Settings > Chat (before that, only for a signed-in
// admin trying it out), or else Chatwoot when that is set up. Everything here is public.
export const dynamic = "force-dynamic";

export async function GET() {
  const headers = { "cache-control": "no-store" };
  const on = (await currentChatSettings()).on || (await currentUser().catch(() => null))?.role === "ADMIN";
  if (!on) return Response.json(chatConfig() ?? {}, { headers });
  const chips = (await chatTopics()).flatMap((t) => (t.chip ? [t.chip] : []));
  return Response.json({ own: true, ai: aiReady(), chips }, { headers });
}
