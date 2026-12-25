"use client";
// "Chat with us" button. Chatwoot's own script is loaded only when a visitor opens the chat, or comes back to one
// they started, so everyone else gets no extra script and no chat cookie.
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import { chatAllowedOn, type ChatConfig } from "@/lib/chat";

declare global {
  interface Window {
    chatwootSettings?: Record<string, unknown>;
    chatwootSDK?: { run: (o: { websiteToken: string; baseUrl: string }) => void };
    $chatwoot?: { toggle: (state?: "open" | "close") => void };
  }
}

type State = "off" | "idle" | "loading" | "ready" | "failed";

const START_TIMEOUT_MS = 15_000;
const useBrowserLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export function ChatButton() {
  const pathname = usePathname();
  const allowed = chatAllowedOn(pathname);
  const [config, setConfig] = useState<ChatConfig | null>(null);
  const [state, setState] = useState<State>("off");
  const started = useRef(false);

  // A script can't be unloaded. Moving from a chat page to checkout or sign-in keeps the same document, so load
  // that page afresh, without the chat, before anything is typed into it.
  useBrowserLayoutEffect(() => {
    if (allowed || !window.chatwootSDK) return;
    document.getElementById("cw-widget-holder")?.remove();
    window.location.reload();
  }, [allowed]);

  const start = useCallback((c: ChatConfig, open: boolean) => {
    if (started.current) return;
    started.current = true;
    setState("loading");
    const fail = () => {
      started.current = false;
      setState("failed");
    };
    const timer = window.setTimeout(fail, START_TIMEOUT_MS);
    window.addEventListener(
      "chatwoot:ready",
      () => {
        window.clearTimeout(timer);
        setState("ready"); // Chatwoot's own button takes over from here
        if (open) window.$chatwoot?.toggle("open");
      },
      { once: true },
    );
    window.chatwootSettings = { position: "right", type: "standard", launcherTitle: "Chat with us", darkMode: "light" };
    if (window.chatwootSDK) return; // a second try after a slow start: it is still on its way
    const s = document.createElement("script");
    s.async = true;
    s.src = `${c.url}/packs/js/sdk.js`;
    s.onload = () => {
      if (chatAllowedOn(window.location.pathname)) window.chatwootSDK?.run({ websiteToken: c.token, baseUrl: c.url });
      else window.location.reload();
    };
    s.onerror = () => {
      window.clearTimeout(timer);
      s.remove();
      fail();
    };
    document.head.appendChild(s);
  }, []);

  useEffect(() => {
    if (!allowed || config) return;
    let live = true;
    fetch("/chat-config")
      .then((r) => (r.ok ? r.json() : {}))
      .then((c: Partial<ChatConfig>) => {
        if (!live || !c.url || !c.token) return;
        const found = { url: c.url, token: c.token };
        setConfig(found);
        setState("idle");
        // This cookie is there once a visitor has opened the chat: show them any reply they missed.
        if (/(?:^|; )cw_conversation=/.test(document.cookie)) start(found, false);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [allowed, config, start]);

  if (!allowed || !config || state === "off" || state === "ready") return null;
  return (
    <div className="chat-launcher fixed right-5 z-30 flex items-center gap-3 print:hidden">
      {state === "failed" && (
        <p role="status" className="max-w-52 rounded-xl border border-ink-100 bg-white px-3 py-2 text-sm text-ink-700 shadow-soft">
          Chat isn&apos;t available right now.{" "}
          <a href="/contact" className="font-semibold text-brand-700 underline underline-offset-2">Contact us</a>
        </p>
      )}
      <button
        type="button"
        onClick={() => start(config, true)}
        disabled={state === "loading"}
        aria-label={state === "loading" ? "Opening chat" : "Chat with us"}
        title="Chat with us"
        className="grid h-16 w-16 place-items-center overflow-hidden rounded-full bg-[#341d85] text-white shadow-[0_8px_24px_rgb(0_0_0/0.16)] transition hover:shadow-[0_8px_32px_rgb(0_0_0/0.4)]"
      >
        {state === "loading" ? <Spinner className="h-6 w-6" /> : <img src="/brand/maxi/chat-button.webp" width={128} height={128} alt="" className="h-full w-full" />}
      </button>
    </div>
  );
}
