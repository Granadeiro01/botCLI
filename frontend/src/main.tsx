import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./App";
import { subscribePush } from "./api";
import { urlBase64ToUint8Array } from "./push";
import "./styles.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

// Service worker + Web Push registration. Wrapped in a function so any
// failure (no SW support, denied permission, network error) is non-fatal.
async function registerPush() {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return;
  try {
    const reg = await navigator.serviceWorker.register("/app/sw.js", {
      type: "module",
      scope: "/app/",
    });
    await navigator.serviceWorker.ready;

    const permission = await Notification.requestPermission();
    if (permission !== "granted") return;

    const vapid = import.meta.env.VITE_VAPID_PUBLIC_KEY as string;
    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapid),
    });

    const json = sub.toJSON();
    await subscribePush({
      endpoint: json.endpoint!,
      keys: {
        p256dh: json.keys?.p256dh ?? "",
        auth: json.keys?.auth ?? "",
      },
    });
  } catch (err) {
    console.warn("push registration failed (non-fatal)", err);
  }
}

registerPush();
