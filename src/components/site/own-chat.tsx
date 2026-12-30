"use client";
// Our own chat window. The assistant answers first; "Talk to a person" brings in our staff, who write from the admin
// panel (components/admin/chat-desk.tsx). New messages are fetched every few seconds while the chat is in use.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Headset, RotateCcw, Send, X } from "lucide-react";
import { ChatText } from "@/components/site/chat-text";
import { Spinner } from "@/components/ui/spinner";
import type { ChatView } from "@/lib/livechat/service";
import { cn } from "@/lib/format";

export interface OwnChatConfig {
  own: true;
  /** Claude writes the answers, not only the prepared ones. */
  ai: boolean;
  chips: string[];
}

type Msg = ChatView["messages"][number];
const EMPTY: ChatView = { status: "NONE", messages: [], askContact: false };
/** Remembers that this browser has a chat, and the last message seen in it. The chat itself is behind a cookie. */
const SEEN = "mt_chat_seen";
const store = {
  get: () => {
    try {
      return localStorage.getItem(SEEN);
    } catch {
      return null;
    }
  },
  set: (v: string | null) => {
    try {
      if (v === null) localStorage.removeItem(SEEN);
      else localStorage.setItem(SEEN, v);
    } catch {
      // Private windows may refuse: the chat still works, without the unread mark.
    }
  },
};

const merge = (old: Msg[], more: Msg[]) => [...new Map([...old, ...more].map((m) => [m.id, m])).values()].sort((a, b) => a.id - b.id);
const withStaff = (s: string) => s === "WAITING" || s === "HUMAN";

export function OwnChat({ config, page }: { config: OwnChatConfig; page: string }) {
  const [open, setOpen] = useState(false);
  const [chat, setChat] = useState<ChatView>(EMPTY);
  const [has, setHas] = useState(false);
  const [seen, setSeen] = useState(0);
  const [text, setText] = useState("");
  const [sending, setSending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const last = useRef(0);
  const era = useRef(0); // goes up when a chat is ended, so a late answer about the old one is ignored
  last.current = chat.messages.at(-1)?.id ?? 0;

  useEffect(() => {
    const s = store.get();
    if (s === null) return;
    setHas(true);
    setSeen(Number(s) || 0);
  }, []);

  const take = useCallback((v: ChatView, from: number) => {
    if (from !== era.current) return;
    if (v.status === "NONE") {
      store.set(null);
      setHas(false);
      setChat(EMPTY);
      return;
    }
    setHas(true);
    setChat((c) => ({ ...v, messages: merge(c.messages, v.messages) }));
  }, []);

  const refresh = useCallback(async () => {
    const from = era.current;
    try {
      const r = await fetch(`/api/chat?after=${last.current}`);
      if (r.ok) take(await r.json(), from);
    } catch {
      // Offline for a moment: the next round tries again.
    }
  }, [take]);

  // How often to look: closely while a person is involved, now and then otherwise, never without a chat.
  const every = !has ? 0 : withStaff(chat.status) ? (open ? 3000 : 10_000) : open ? 10_000 : 0;
  useEffect(() => {
    if (has) void refresh();
  }, [has, open, refresh]);
  useEffect(() => {
    if (!every) return;
    const t = setInterval(refresh, every);
    return () => clearInterval(t);
  }, [every, refresh]);

  const newest = chat.messages.at(-1)?.id ?? 0;
  const unread = open ? 0 : chat.messages.filter((m) => m.id > seen && m.from !== "you").length;
  useEffect(() => {
    if (!open || !newest || newest <= seen) return;
    setSeen(newest);
    store.set(String(newest));
  }, [open, newest, seen]);

  useLayoutEffect(() => {
    if (open) list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [open, newest, sending, chat.askContact]);

  // On a phone the window fills the screen above the keyboard, and the page behind stays put.
  useEffect(() => {
    if (!open) return;
    const small = window.matchMedia("(max-width: 639.98px)");
    const vv = window.visualViewport;
    const fit = () => {
      const el = panel.current;
      if (!el) return;
      el.style.height = small.matches && vv ? `${vv.height}px` : "";
      el.style.top = small.matches && vv ? `${vv.offsetTop}px` : "";
      document.body.style.overflow = small.matches ? "hidden" : "";
      list.current?.scrollTo({ top: list.current.scrollHeight });
    };
    fit();
    vv?.addEventListener("resize", fit);
    vv?.addEventListener("scroll", fit);
    if (!small.matches) box.current?.focus();
    return () => {
      vv?.removeEventListener("resize", fit);
      vv?.removeEventListener("scroll", fit);
      document.body.style.overflow = "";
    };
  }, [open]);

  const post = async (body: Record<string, unknown>): Promise<string | null> => {
    const from = era.current;
    try {
      const r = await fetch("/api/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, page, after: last.current }) });
      const v = await r.json();
      if (!r.ok) return v.error ?? "That didn't go through. Please try again.";
      if (store.get() === null) store.set(String(last.current));
      take(v, from);
      return null;
    } catch {
      return "That didn't go through. Check your connection and try again.";
    }
  };

  const say = async (raw: string) => {
    const t = raw.trim();
    if (!t || sending) return;
    setError(null);
    setText("");
    setSending(t);
    const e = await post({ do: "say", text: t });
    setSending(null);
    if (e) {
      setError(e);
      setText(t);
    }
  };
  const person = async () => {
    setError(null);
    setSending("");
    setError(await post({ do: "person" }));
    setSending(null);
  };
  const end = async () => {
    era.current++;
    store.set(null);
    setHas(false);
    setSeen(0);
    setChat(EMPTY);
    setError(null);
    await fetch("/api/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ do: "end" }) }).catch(() => {});
  };
  const close = () => {
    setOpen(false);
    launcher.current?.focus();
  };

  const staff = withStaff(chat.status);
  const staffName = chat.messages.findLast((m) => m.from === "staff")?.name;
  const sub = chat.status === "HUMAN" ? `You're chatting with ${staffName ?? "our team"}` : chat.status === "WAITING" ? "Waiting for our team" : "Automatic assistant";

  return (
    <>
      <div className="chat-launcher fixed right-5 z-30 print:hidden">
        <button
          ref={launcher}
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-label={open ? "Close chat" : unread ? `Chat with us, ${unread} new message${unread === 1 ? "" : "s"}` : "Chat with us"}
          title="Chat with us"
          className="relative block h-16 w-16 rounded-full bg-[#341d85] text-white shadow-[0_8px_24px_rgb(0_0_0/0.16)] transition hover:shadow-[0_8px_32px_rgb(0_0_0/0.4)]"
        >
          <span className="grid h-full w-full place-items-center overflow-hidden rounded-full">
            {open ? <X className="h-6 w-6" /> : <img src="/brand/maxi/chat-button.webp" width={128} height={128} alt="" className="h-full w-full" />}
          </span>
          {unread > 0 && <span className="absolute -right-0.5 -top-0.5 grid h-6 min-w-6 place-items-center rounded-full bg-rose-600 px-1.5 text-xs font-bold text-white ring-2 ring-white">{unread}</span>}
        </button>
      </div>

      {open && (
        <div
          ref={panel}
          role="dialog"
          aria-label="Chat with Max Travel"
          onKeyDown={(e) => e.key === "Escape" && close()}
          className="chat-panel fixed inset-x-0 top-0 z-50 flex h-dvh flex-col overflow-hidden bg-white sm:inset-x-auto sm:right-5 sm:top-auto sm:w-[384px] sm:rounded-2xl sm:border sm:border-ink-100 sm:shadow-lift print:hidden"
        >
          <header className="flex shrink-0 items-center gap-3 bg-[#341d85] px-4 py-3 text-white">
            <img src="/brand/maxi/chat-button.webp" width={128} height={128} alt="" className="h-10 w-10 rounded-full" />
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-bold leading-tight">{staff ? "Max Travel" : "Maxi from Max Travel"}</p>
              <p className="truncate text-xs text-white/80" aria-live="polite">{sub}</p>
            </div>
            {has && (
              <button type="button" onClick={end} aria-label="Start a new chat" title="Start a new chat" className="grid h-11 w-11 place-items-center rounded-xl hover:bg-white/10">
                <RotateCcw className="h-4.5 w-4.5" />
              </button>
            )}
            <button type="button" onClick={close} aria-label="Close chat" className="-mr-2 grid h-11 w-11 place-items-center rounded-xl hover:bg-white/10">
              <X className="h-5 w-5" />
            </button>
          </header>

          <div ref={list} role="log" aria-live="polite" className="flex-1 space-y-2.5 overflow-y-auto overscroll-contain bg-ink-50 px-4 py-4">
            <Bubble from="assistant">Hi, I&apos;m Maxi, Max Travel&apos;s automatic assistant. Ask me a question, or ask for a person at any time. Please don&apos;t send card or passport numbers here.</Bubble>
            {!chat.messages.length && sending === null && (
              <div className="flex flex-wrap gap-2 pt-1">
                {config.chips.map((c) => (
                  <button key={c} type="button" onClick={() => say(c)} className="min-h-10 rounded-full border border-brand-200 bg-white px-3.5 py-2 text-left text-sm font-medium text-brand-700 hover:bg-brand-50">
                    {c}
                  </button>
                ))}
              </div>
            )}
            {chat.messages.map((m) =>
              m.from === "note" ? (
                <p key={m.id} className="mx-auto max-w-[90%] py-1 text-center text-xs leading-relaxed text-ink-600">{m.text}</p>
              ) : (
                <Bubble key={m.id} from={m.from} name={m.name}>
                  <ChatText text={m.text} web={m.from === "staff"} />
                </Bubble>
              ),
            )}
            {!!sending && !chat.messages.some((m) => m.id > seen && m.from === "you" && m.text === sending) && <Bubble from="you">{sending}</Bubble>}
            {!!sending && !staff && (
              <p className="flex items-center gap-2 pl-1 text-xs text-ink-500">
                <Spinner className="h-3.5 w-3.5" /> Maxi is typing
              </p>
            )}
            {chat.askContact && <ContactForm onSend={(name, contact) => post({ do: "contact", name, contact })} />}
          </div>

          <div className="shrink-0 border-t border-ink-100 bg-white px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2.5">
            {error && <p role="alert" className="px-1 pb-2 text-sm text-rose-700">{error}</p>}
            {!staff && (
              <button type="button" onClick={person} disabled={sending !== null} className="mb-2 inline-flex h-10 items-center gap-2 rounded-full bg-brand-50 px-4 text-sm font-semibold text-brand-700 hover:bg-brand-100 disabled:opacity-50">
                <Headset className="h-4 w-4" /> Talk to a person
              </button>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void say(text);
              }}
              className="flex items-end gap-2"
            >
              <textarea
                ref={box}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
                  e.preventDefault();
                  void say(text);
                }}
                rows={1}
                maxLength={1000}
                aria-label="Your message"
                placeholder="Write a message"
                className="field-sizing-content max-h-28 min-h-11 flex-1 resize-none rounded-xl border border-ink-200 px-3.5 py-2.5 text-base leading-snug text-ink-900 placeholder:text-ink-500 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/15 sm:text-sm"
              />
              <button type="submit" disabled={!text.trim() || sending !== null} aria-label="Send" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-600 text-white hover:bg-brand-700 disabled:opacity-40">
                <Send className="h-4.5 w-4.5" />
              </button>
            </form>
            <p className="mt-2 px-1 text-[11px] leading-snug text-ink-500">
              {config.ai ? "Answers are written by AI (Claude) and can be wrong. " : ""}
              <a href="/privacy" className="underline underline-offset-2">How we use your chat</a>
            </p>
          </div>
        </div>
      )}
    </>
  );
}

function Bubble({ from, name, children }: { from: "you" | "assistant" | "staff"; name?: string; children: React.ReactNode }) {
  return (
    <div className={cn("flex flex-col", from === "you" ? "items-end" : "items-start")}>
      {from === "staff" && name && <span className="mb-0.5 pl-1 text-xs font-semibold text-ink-600">{name}</span>}
      <div
        className={cn(
          "max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed",
          from === "you" ? "rounded-br-md bg-brand-600 text-white" : from === "staff" ? "rounded-bl-md bg-emerald-50 text-ink-900 ring-1 ring-emerald-600/15" : "rounded-bl-md bg-white text-ink-900 ring-1 ring-ink-100",
        )}
      >
        {children}
      </div>
    </div>
  );
}

function ContactForm({ onSend }: { onSend: (name: string, contact: string) => Promise<string | null> }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const field = "h-11 w-full rounded-xl border border-ink-200 px-3.5 text-base text-ink-900 placeholder:text-ink-500 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/15 sm:text-sm";
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        setBusy(true);
        setError(await onSend(String(fd.get("name") ?? ""), String(fd.get("contact") ?? "")));
        setBusy(false);
      }}
      className="space-y-2.5 rounded-2xl bg-white p-3.5 ring-1 ring-ink-100"
      noValidate
    >
      <p className="text-sm font-semibold text-ink-900">How can we reach you?</p>
      <input name="name" autoComplete="name" maxLength={80} placeholder="Your name (optional)" aria-label="Your name (optional)" className={field} />
      <input name="contact" autoComplete="tel" maxLength={120} placeholder="Mobile number or email" aria-label="Mobile number or email" aria-invalid={!!error} className={field} />
      {error && <p role="alert" className="text-xs font-medium text-rose-600">{error}</p>}
      <button type="submit" disabled={busy} className="h-11 w-full rounded-xl bg-brand-600 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50">
        {busy ? "Sending…" : "Send"}
      </button>
    </form>
  );
}
