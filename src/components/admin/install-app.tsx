"use client";
// Offers to install the panel as an app on Android. Chrome says once per page load that it can be installed, often
// before the Chats page is open, so the panel's frame imports this file and it listens from the start.
import { useEffect, useState, useSyncExternalStore } from "react";
import { Download, EllipsisVertical } from "lucide-react";
import { Button } from "@/components/ui";

type InstallEvent = Event & { prompt: () => Promise<unknown> };
let offer: InstallEvent | null = null;
const watchers = new Set<() => void>();
const keep = (e: InstallEvent | null) => {
  offer = e;
  watchers.forEach((w) => w());
};
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    keep(e as InstallEvent);
  });
}
const watch = (w: () => void) => {
  watchers.add(w);
  return () => void watchers.delete(w);
};

export function InstallApp() {
  const ready = useSyncExternalStore(watch, () => offer, () => null);
  const [show, setShow] = useState(false);
  useEffect(() => {
    setShow(/Android/.test(navigator.userAgent) && !window.matchMedia("(display-mode: standalone)").matches);
    const done = () => setShow(false);
    window.addEventListener("appinstalled", done);
    return () => window.removeEventListener("appinstalled", done);
  }, []);
  if (!show) return null;
  return (
    <section className="flex flex-wrap items-center gap-3 rounded-2xl border border-brand-200 bg-white p-4 shadow-soft">
      <div className="min-w-56 flex-1">
        <h2 className="font-bold text-ink-900">Install Max Admin on this phone</h2>
        {ready ? (
          <p className="mt-0.5 text-sm text-ink-600">It gets its own icon and opens like an app.</p>
        ) : (
          <p className="mt-0.5 text-sm text-ink-600">
            In Chrome, tap the menu <EllipsisVertical className="inline h-4 w-4" aria-label="with three dots" />, then &quot;Add to Home screen&quot;, then &quot;Install&quot;. If it is installed already, open it from its icon.
          </p>
        )}
      </div>
      {ready && (
        <Button
          type="button"
          onClick={() => {
            // Chrome allows one question per offer.
            void ready.prompt().catch(() => {});
            keep(null);
          }}
        >
          <Download className="h-4 w-4" /> Install
        </Button>
      )}
    </section>
  );
}
