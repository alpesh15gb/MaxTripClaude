"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { MessageCircle } from "lucide-react";
import { useAdminHref } from "@/components/admin/admin-path";
import { Badge, type Tone } from "@/components/ui/badge";
import type { ChatRow } from "@/lib/livechat/service";
import { cn, timeAgo } from "@/lib/format";

export const CHAT_STATUS: Record<string, { text: string; tone: Tone }> = {
  WAITING: { text: "Waiting for you", tone: "negative" },
  HUMAN: { text: "With staff", tone: "positive" },
  BOT: { text: "Assistant", tone: "neutral" },
  CLOSED: { text: "Closed", tone: "neutral" },
};

export function ChatInbox({ initial, show }: { initial: ChatRow[]; show: "open" | "all" }) {
  const adminHref = useAdminHref();
  const [rows, setRows] = useState(initial);
  const [lost, setLost] = useState(false);
  useEffect(() => setRows(initial), [initial]);
  useEffect(() => {
    let live = true;
    const look = async () => {
      if (document.hidden) return;
      try {
        const r = await fetch(`${adminHref("/admin/chats/feed")}?show=${show}`);
        if (r.status === 401) return window.location.reload(); // signed out: the page sends them to sign in
        if (!r.ok) throw new Error();
        const next = await r.json();
        if (live) {
          setRows(next);
          setLost(false);
        }
      } catch {
        if (live) setLost(true);
      }
    };
    const t = setInterval(look, 5000);
    document.addEventListener("visibilitychange", look);
    return () => {
      live = false;
      clearInterval(t);
      document.removeEventListener("visibilitychange", look);
    };
  }, [adminHref, show]);

  const tab = (to: "open" | "all", label: string) => (
    <Link href={adminHref(to === "open" ? "/admin/chats" : "/admin/chats?show=all")} aria-current={show === to ? "page" : undefined} className={cn("inline-flex h-10 items-center rounded-full px-4 text-sm font-semibold", show === to ? "bg-brand-600 text-white" : "bg-white text-ink-700 ring-1 ring-ink-200 hover:bg-ink-50")}>
      {label}
    </Link>
  );
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {tab("open", "For staff")}
        {tab("all", "All chats")}
        {lost && <span className="text-sm text-amber-800">Reconnecting…</span>}
      </div>
      {rows.length === 0 ? (
        <div className="rounded-2xl border border-ink-100 bg-white px-5 py-14 text-center shadow-soft">
          <MessageCircle className="mx-auto h-6 w-6 text-ink-400" />
          <p className="mt-3 font-semibold text-ink-900">Nobody is waiting</p>
          <p className="mt-1 text-sm text-ink-500">{show === "open" ? "Chats appear here when a customer asks for a person." : "No chats yet."}</p>
        </div>
      ) : (
        <ul className="divide-y divide-ink-100 overflow-hidden rounded-2xl border border-ink-100 bg-white shadow-soft">
          {rows.map((c) => {
            const s = CHAT_STATUS[c.status] ?? CHAT_STATUS.CLOSED;
            const badge = <Badge tone={s.tone} className="whitespace-nowrap">{c.status === "HUMAN" && c.staffName ? `With ${c.staffName}` : s.text}</Badge>;
            return (
              <li key={c.id}>
                <Link href={adminHref(`/admin/chats/${c.id}`)} className="flex items-center gap-3 px-4 py-3.5 hover:bg-ink-50 sm:px-5">
                  <span title={c.online ? "On the website now" : undefined} className={cn("h-2.5 w-2.5 shrink-0 rounded-full", c.online ? "bg-emerald-500" : "bg-ink-200")} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-2">
                      <span className={cn("truncate text-ink-900", c.unread ? "font-bold" : "font-semibold")}>{c.who}</span>
                      <span className="shrink-0 text-xs text-ink-500" suppressHydrationWarning>{timeAgo(c.at)}</span>
                    </span>
                    <span className={cn("block truncate text-sm", c.unread ? "text-ink-900" : "text-ink-500")}>{c.lastText || "No message yet"}</span>
                    <span className="mt-1.5 block sm:hidden">{badge}</span>
                  </span>
                  {c.unread > 0 && <span className="grid h-6 min-w-6 place-items-center rounded-full bg-rose-600 px-1.5 text-xs font-bold text-white">{c.unread}</span>}
                  <span className="hidden shrink-0 sm:block">{badge}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
