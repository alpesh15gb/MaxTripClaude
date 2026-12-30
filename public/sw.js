// Shows chat notifications on staff phones and browsers, and opens the chat when one is tapped. It is registered only
// from the admin panel and touches nothing else: no caching, no requests.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (e) => {
  let n = {};
  try {
    n = e.data.json();
  } catch {
    // Every push has to show something, or the phone stops accepting them.
  }
  e.waitUntil(
    self.registration.showNotification(n.title || "Max Travel chat", {
      body: n.body || "Open the admin panel to see it.",
      tag: n.tag || "chat",
      renotify: true,
      icon: "/brand/app/admin-192.png",
      badge: "/brand/app/badge-96.png", // the small sign in Android's status bar: only its shape shows
      data: { url: n.url || self.registration.scope },
    }),
  );
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL(e.notification.data.url, self.location.origin);
  if (url.origin !== self.location.origin) return;
  e.waitUntil(
    (async () => {
      const open = (await self.clients.matchAll({ type: "window", includeUncontrolled: true })).filter((c) => c.url.startsWith(self.registration.scope));
      const here = open.find((c) => new URL(c.url).pathname === url.pathname) || open[0];
      if (!here) return self.clients.openWindow(url.href);
      await here.focus().catch(() => {});
      // The page moves itself (components/admin/chat-push.tsx).
      here.postMessage({ type: "open", path: url.pathname });
    })(),
  );
});
