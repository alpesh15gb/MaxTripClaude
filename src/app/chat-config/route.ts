import { chatConfig } from "@/lib/chat";

// Where the chat button finds the chat server. Read at run time, like /ga.js, so it can be set on the server.
// Both values are public: every Chatwoot website shows them in its page source.
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json(chatConfig() ?? {}, { headers: { "cache-control": "private, max-age=300" } });
}
