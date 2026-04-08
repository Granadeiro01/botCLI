import type { Message } from "./types";
import { API_TOKEN } from "./api";

// Opens a WebSocket to the bus tail and invokes onMessage for every new message.
// Reconnects automatically with a 2s delay on close/error.
// Returns a teardown function that prevents further reconnects.
export function createFeedSocket(
  onMessage: (msg: Message) => void,
): () => void {
  let ws: WebSocket | null = null;
  let alive = true;
  let reconnectTimer: number | null = null;

  const connect = () => {
    if (!alive) return;
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const url = `${proto}//${location.host}/ws?token=${encodeURIComponent(API_TOKEN)}`;
    ws = new WebSocket(url);
    ws.onmessage = (e) => {
      try {
        const msg = JSON.parse(e.data) as Message;
        onMessage(msg);
      } catch (err) {
        console.error("ws parse error", err);
      }
    };
    ws.onclose = () => {
      if (!alive) return;
      reconnectTimer = window.setTimeout(connect, 2000);
    };
    ws.onerror = () => {
      ws?.close();
    };
  };

  connect();

  return () => {
    alive = false;
    if (reconnectTimer != null) window.clearTimeout(reconnectTimer);
    ws?.close();
  };
}
