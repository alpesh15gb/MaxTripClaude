"use client";
// One chat, as staff see it. Fits the screen of a phone: the conversation scrolls, the reply box stays put.
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Bot, ChevronLeft, Mail, MessageCircle, Phone, Send, User, X } from "lucide-react";
import { ChatText } from "@/components/site/chat-text";
import { useAdminHref } from "@/components/admin/admin-path";
import { Badge } from "@/components/ui/badge";
import { Button, Spinner } from "@/components/ui";
import { endChat, giveChatBack, replyToChat } from "@/lib/admin/actions/chats";
import type { StaffView } from "@/lib/livechat/service";
import { cn, timeAgo } from "@/lib/format";
import { CHAT_STATUS } from "./chat-inbox";
import { toast } from "./client";

const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

export function ChatDesk({ initial }: { initial: StaffView }) {
  const adminHref = useAdminHref();
  const [view, setView] = useState(initial);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [lost, setLost] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const { chat, messages } = view;
  const id = chat.id;
  const last = useRef(0);
  last.current = messages.at(-1)?.id ?? 0;

  const look = useCallback(async () => {
    try {
      const r = await fetch(`${adminHref("/admin/chats/feed")}?id=${encodeURIComponent(id)}&after=${last.current}`);
      if (r.status === 401) return window.location.reload();
      if (!r.ok) throw new Error();
      const v: StaffView = await r.json();
      setView((old) => ({ chat: v.chat, messages: [...new Map([...old.messages, ...v.messages].map((m) => [m.id, m])).values()].sort((a, b) => a.id - b.id) }));
      setLost(false);
    } catch {
      setLost(true);
    }
  }, [adminHref, id]);

  useEffect(() => {
    const tick = () => {
      if (!document.hidden) void look();
    };
    const t = setInterval(tick, 3000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [look]);

  const newest = messages.at(-1)?.id;
  useLayoutEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [newest]);

  const act = async (work: () => Promise<{ ok: boolean; message?: string }>) => {
    setBusy(true);
    try {
      const r = await work();
      if (!r.ok || (r.message && r.message !== "Sent")) toast(r.message ?? "Something went wrong", r.ok ? "info" : "error");
      await look();
      return r.ok;
    } catch {
      toast("That didn't go through. Check your connection and try again.", "error");
      return false;
    } finally {
      setBusy(false);
    }
  };
  const send = async () => {
    const t = text.trim();
    if (!t || busy) return;
    if (await act(() => replyToChat(id, t))) setText("");
  };

  const s = CHAT_STATUS[chat.status] ?? CHAT_STATUS.CLOSED;
  const digits = chat.phone?.replace(/\D/g, "") ?? "";
  const intl = digits.length === 10 ? `91${digits}` : digits;
  const link = "inline-flex h-10 items-center gap-1.5 rounded-xl border border-ink-200 bg-white px-3 text-sm font-semibold text-ink-700 hover:bg-ink-50";
  return (
    <div className="-mx-4 -my-6 flex h-[calc(100dvh-65px)] flex-col bg-white sm:mx-0 sm:my-0 sm:h-[calc(100dvh-7.5rem)] sm:rounded-2xl sm:border sm:border-ink-100 sm:shadow-soft">
      <header className="shrink-0 space-y-2.5 border-b border-ink-100 px-3 py-2.5 sm:px-4">
        <div className="flex items-center gap-2">
          <Link href={adminHref("/admin/chats")} aria-label="All chats" className="-ml-1 grid h-11 w-9 shrink-0 place-items-center rounded-xl text-ink-600 hover:bg-ink-100">
            <ChevronLeft className="h-5 w-5" />
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-base font-bold leading-tight text-ink-900">{chat.who}</h1>
            <p className="truncate text-xs text-ink-500" suppressHydrationWarning>
              {lost ? "Reconnecting…" : chat.online ? "On the website now" : chat.seenAt ? `Left the website ${timeAgo(chat.seenAt)}` : "Not on the website"}
              {chat.page && ` · wrote from ${chat.page === "/" ? "the home page" : chat.page}`}
            </p>
          </div>
          <Badge tone={s.tone} className="whitespace-nowrap">{s.text}</Badge>
        </div>
        <div className="flex flex-wrap gap-2">
          {chat.phone && <a href={`tel:+${intl}`} className={link}><Phone className="h-4 w-4" /> Call</a>}
          {chat.phone && <a href={`https://wa.me/${intl}`} target="_blank" rel="noreferrer" className={link}><MessageCircle className="h-4 w-4" /> WhatsApp</a>}
          {chat.email && <a href={`mailto:${chat.email}`} className={link}><Mail className="h-4 w-4" /> Email</a>}
          {chat.userId && <Link href={adminHref(`/admin/customers/${chat.userId}`)} className={link}><User className="h-4 w-4" /> Bookings</Link>}
          {(chat.status === "WAITING" || chat.status === "HUMAN") && <button type="button" disabled={busy} onClick={() => act(() => giveChatBack(id))} className={link}><Bot className="h-4 w-4" /> Hand to assistant</button>}
          {chat.status !== "CLOSED" && <button type="button" disabled={busy} onClick={() => act(() => endChat(id))} className={link}><X className="h-4 w-4" /> Close chat</button>}
        </div>
      </header>

      <div ref={list} role="log" aria-live="polite" className="flex-1 space-y-2.5 overflow-y-auto overscroll-contain bg-ink-50 px-3 py-4 sm:px-5">
        {messages.map((m) => {
          if (m.sender === "NOTE" || m.sender === "PRIVATE")
            return (
              <p key={m.id} className="mx-auto max-w-[90%] py-1 text-center text-xs leading-relaxed text-ink-600">
                {m.text}
                {m.sender === "PRIVATE" && " (only staff see this)"}
              </p>
            );
          const ours = m.sender !== "CUSTOMER";
          return (
            <div key={m.id} className={cn("flex flex-col", ours ? "items-end" : "items-start")}>
              <div className={cn("max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2.5 text-[15px] leading-relaxed sm:max-w-[70%] sm:text-sm", m.sender === "STAFF" ? "rounded-br-md bg-brand-600 text-white" : ours ? "rounded-br-md bg-brand-50 text-ink-900 ring-1 ring-brand-600/10" : "rounded-bl-md bg-white text-ink-900 ring-1 ring-ink-100")}>
                {ours ? <ChatText text={m.text} web={m.sender === "STAFF"} /> : m.text}
              </div>
              <span className="mt-0.5 px-1 text-[11px] text-ink-500">
                {m.sender === "STAFF" ? `${m.name} · ` : m.sender === "BOT" ? `${m.source === "AI" ? "Assistant (AI)" : "Assistant (prepared answer)"} · ` : ""}
                {clock(m.at)}
              </span>
            </div>
          );
        })}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
        className="flex shrink-0 items-end gap-2 border-t border-ink-100 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:rounded-b-2xl"
      >
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            // On a phone Enter starts a new line; on a computer it sends.
            if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || window.matchMedia("(pointer: coarse)").matches) return;
            e.preventDefault();
            void send();
          }}
          rows={1}
          maxLength={2000}
          aria-label={`Reply to ${chat.who}`}
          placeholder={chat.status === "BOT" ? "Reply to take over from the assistant" : "Write a reply"}
          className="field-sizing-content max-h-36 min-h-11 flex-1 resize-none rounded-xl border border-ink-200 px-3.5 py-2.5 text-base leading-snug text-ink-900 placeholder:text-ink-500 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/15 sm:text-sm"
        />
        <Button type="submit" disabled={busy || !text.trim()} aria-label="Send reply" className="px-4">
          {busy ? <Spinner className="h-4 w-4" /> : <Send className="h-4 w-4" />}
        </Button>
      </form>
    </div>
  );
}
