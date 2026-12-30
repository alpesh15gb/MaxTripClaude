import { requireAdmin } from "@/lib/auth";
import { ChatInbox } from "@/components/admin/chat-inbox";
import { InstallApp } from "@/components/admin/install-app";
import { ChatPush } from "@/components/admin/chat-push";
import { PageHeader } from "@/components/admin/ui";
import { Alert, LinkButton } from "@/components/ui";
import { adminHref } from "@/lib/admin/path";
import { pushKeys } from "@/lib/livechat/push";
import { chatList, currentChatSettings } from "@/lib/livechat/service";

export const metadata = { title: "Chats" };

export default async function ChatsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdmin();
  const show = (await searchParams).show === "all" ? "all" : "open";
  const [rows, s, keys] = await Promise.all([chatList(show), currentChatSettings(), pushKeys()]);
  return (
    <div className="animate-fade-up">
      <PageHeader title="Chats" sub="Customers who asked for a person come first. When you reply, the automatic assistant stays quiet." actions={<LinkButton href={adminHref("/admin/settings?section=chat")} variant="outline" size="sm">Chat settings</LinkButton>} />
      <div className="mb-5 space-y-4">
        {!s.on && <Alert tone="info">Customers can&apos;t see this chat yet. You can try it on the website in this browser, then turn it on in Chat settings.</Alert>}
        <InstallApp />
        <ChatPush publicKey={keys.publicKey} />
      </div>
      <ChatInbox initial={rows} show={show} />
    </div>
  );
}
