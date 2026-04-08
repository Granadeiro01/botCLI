/// <reference lib="webworker" />

import { precacheAndRoute, createHandlerBoundToURL } from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";

declare const self: ServiceWorkerGlobalScope;

// Vite-plugin-pwa (injectManifest) injects this constant at build time.
precacheAndRoute(self.__WB_MANIFEST);

// Single-page app: route every navigation back to /app/index.html from cache.
const handler = createHandlerBoundToURL("/app/index.html");
registerRoute(
  new NavigationRoute(handler, {
    denylist: [/^\/api\//, /^\/ws/],
  }),
);

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

// Web Push handler. Payload is JSON {title, body} sent by api.send_push().
self.addEventListener("push", (event) => {
  let title = "botctl";
  let body = "";
  if (event.data) {
    try {
      const data = event.data.json();
      title = data.title ?? title;
      body = data.body ?? "";
    } catch {
      body = event.data.text();
    }
  }
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/app/icon-192.png",
      badge: "/app/icon-192.png",
      tag: "botctl",
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window" }).then((clients) => {
      for (const c of clients) {
        if ("focus" in c) return (c as WindowClient).focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow("/app/");
    }),
  );
});
