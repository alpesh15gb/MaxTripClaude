import { requireAdmin } from "@/lib/auth";
import { notFound } from "next/navigation";
import { ChatDesk } from "@/components/admin/chat-desk";
import { ChatPush } from "@/components/admin/chat-push";
import { pushKeys } from "@/lib/livechat/push";
import { staffView } from "@/lib/livechat/service";

export const metadata = { title: "Chat" };

export default async function ChatPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const [view, keys] = await Promise.all([staffView(id), pushKeys()]);
  if (!view) notFound();
  return (
    <>
      <ChatPush publicKey={keys.publicKey} quiet />
      <ChatDesk key={id} initial={view} />
    </>
  );
}
