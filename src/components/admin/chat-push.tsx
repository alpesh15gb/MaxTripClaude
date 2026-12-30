"use client";
// Turns chat notifications on for this phone or browser. An iPhone allows them only when the panel was added to the
// Home Screen and opened from there, so in Safari this shows how to do that instead.
import { useCallback, useEffect, useState } from "react";
import { BellRing, Share, SquarePlus } from "lucide-react";
import { useAdminHref } from "@/components/admin/admin-path";
import { Alert, Button, Spinner } from "@/components/ui";
import { addPushDevice, removePushDevice, testPush } from "@/lib/admin/actions/chats";
import { toast } from "./client";

type State = "checking" | "install" | "unsupported" | "blocked" | "off" | "on";

const bytes = (b64: string) => Uint8Array.from(atob(b64.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const sameKey = (a: ArrayBuffer | null | undefined, b: Uint8Array) => !!a && a.byteLength === b.length && new Uint8Array(a).every((v, i) => v === b[i]);
const isApplePhone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
function deviceName() {
  const u = navigator.userAgent;
  const on = isApplePhone() ? (/iPhone/.test(u) ? "iPhone" : "iPad") : /Android/.test(u) ? "Android" : /Windows/.test(u) ? "Windows" : /Mac/.test(u) ? "Mac" : "Computer";
  const by = isApplePhone() ? "" : /Edg\//.test(u) ? "Edge" : /Firefox/.test(u) ? "Firefox" : /Chrome/.test(u) ? "Chrome" : /Safari/.test(u) ? "Safari" : "";
  return [on, by].filter(Boolean).join(" ");
}

export function ChatPush({ publicKey, quiet }: { publicKey: string; /** Only keep this device signed up; show nothing. */ quiet?: boolean }) {
  const adminHref = useAdminHref();
  const scope = adminHref("/admin");
  const [state, setState] = useState<State>("checking");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const signUp = useCallback(async () => {
    const reg = await navigator.serviceWorker.register("/sw.js", { scope });
    for (let i = 0; !reg.active && i < 50; i++) await new Promise((r) => setTimeout(r, 100));
    const key = bytes(publicKey);
    let sub = await reg.pushManager.getSubscription();
    // Made with an older key pair: it can't be used any more.
    if (sub && !sameKey(sub.options.applicationServerKey, key)) {
      await sub.unsubscribe();
      sub = null;
    }
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    const r = await addPushDevice({ ...sub.toJSON(), label: deviceName() });
    if (!r.ok) throw new Error(r.message);
  }, [publicKey, scope]);

  useEffect(() => {
    let live = true;
    const set = (s: State) => live && setState(s);
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return set(isApplePhone() ? "install" : "unsupported");
      if (Notification.permission === "denied") return set("blocked");
      const reg = await navigator.serviceWorker.getRegistration(scope);
      if (Notification.permission !== "granted" || !(await reg?.pushManager.getSubscription())) return set("off");
      // Sign up again each time: the phone may have a new address, or the server may have lost the old one.
      await signUp().then(() => set("on"), () => set("off"));
    })().catch(() => set("off"));
    return () => {
      live = false;
    };
  }, [scope, signUp]);

  // A tapped notification asks the open panel to show that chat (public/sw.js).
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const go = (e: MessageEvent) => {
      const path = e.data?.type === "open" ? String(e.data.path) : "";
      if (path.startsWith(`${scope}/`) && path !== window.location.pathname) window.location.assign(path);
    };
    navigator.serviceWorker.addEventListener("message", go);
    navigator.serviceWorker.startMessages();
    return () => navigator.serviceWorker.removeEventListener("message", go);
  }, [scope]);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError((e as Error).message || "That didn't work. Please try again.");
    }
    setBusy(false);
  };
  const turnOn = () =>
    run(async () => {
      const p = await Notification.requestPermission();
      if (p !== "granted") return setState(p === "denied" ? "blocked" : "off");
      await signUp();
      setState("on");
      toast("Notifications are on for this device");
    });
  const turnOff = () =>
    run(async () => {
      const sub = await (await navigator.serviceWorker.getRegistration(scope))?.pushManager.getSubscription();
      if (sub) {
        await removePushDevice(sub.endpoint);
        await sub.unsubscribe();
      }
      setState("off");
    });
  const test = () =>
    run(async () => {
      const r = await testPush();
      if (!r.ok) throw new Error(r.message);
      toast(r.message ?? "Sent");
    });

  if (quiet || state === "checking") return null;
  if (state === "on")
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-ink-100 bg-white px-4 py-3 shadow-soft">
        <p className="flex min-w-48 flex-1 items-center gap-2 text-sm font-semibold text-ink-900">
          <BellRing className="h-4 w-4 text-emerald-600" /> Notifications are on for this device
        </p>
        <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={test}>{busy && <Spinner className="h-4 w-4" />} Send a test</Button>
        <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={turnOff}>Turn off</Button>
        {error && <p role="alert" className="w-full text-sm text-rose-700">{error}</p>}
      </div>
    );
  if (state === "blocked") return <Alert tone="warning" title="Notifications are blocked for this site">Allow them for Max Admin in your phone&apos;s or browser&apos;s settings, then open this page again.</Alert>;
  if (state === "unsupported") return <Alert tone="warning">This browser can&apos;t show notifications. Use Chrome, Edge, Firefox or Safari, or an iPhone with iOS 16.4 or later.</Alert>;
  if (state === "install")
    return (
      <section className="rounded-2xl border border-brand-200 bg-white p-5 shadow-soft">
        <h2 className="font-bold text-ink-900">Get chat notifications on this iPhone</h2>
        <ol className="mt-3 space-y-2.5 text-sm text-ink-700">
          <li className="flex gap-2.5"><Share className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" /> <span>Open this page in Safari and tap the Share button.</span></li>
          <li className="flex gap-2.5"><SquarePlus className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" /> <span>Choose &quot;Add to Home Screen&quot;, then Add.</span></li>
          <li className="flex gap-2.5"><BellRing className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" /> <span>Open Max Admin from the Home Screen, sign in, and tap &quot;Turn on notifications&quot; under Chats.</span></li>
        </ol>
        <p className="mt-3 text-xs text-ink-500">Needs iOS 16.4 or later.</p>
      </section>
    );
  return (
    <section className="flex flex-wrap items-center gap-3 rounded-2xl border border-brand-200 bg-white p-4 shadow-soft">
      <div className="min-w-56 flex-1">
        <h2 className="font-bold text-ink-900">Get a notification when a customer needs you</h2>
        <p className="mt-0.5 text-sm text-ink-600">Turn this on once on each phone or computer you answer from.</p>
        {error && <p role="alert" className="mt-1 text-sm text-rose-700">{error}</p>}
      </div>
      <Button type="button" disabled={busy} onClick={turnOn}>{busy ? <Spinner className="h-4 w-4" /> : <BellRing className="h-4 w-4" />} Turn on notifications</Button>
    </section>
  );
}
