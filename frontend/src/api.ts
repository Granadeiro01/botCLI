import type { Bot, Message } from "./types";

const TOKEN = import.meta.env.VITE_API_TOKEN as string;

function authHeaders(): HeadersInit {
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${TOKEN}`,
  };
}

async function jsonOrThrow<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let detail: unknown = null;
    try {
      detail = await res.json();
    } catch {
      /* ignore */
    }
    throw new Error(`api ${res.status}: ${JSON.stringify(detail)}`);
  }
  return (await res.json()) as T;
}

export function getFeed(limit = 50, offset = 0): Promise<Message[]> {
  return fetch(`/api/feed?limit=${limit}&offset=${offset}`, {
    headers: authHeaders(),
  }).then(jsonOrThrow<Message[]>);
}

export function getBotFeed(
  botName: string,
  limit = 50,
  offset = 0,
): Promise<Message[]> {
  return fetch(
    `/api/feed/${encodeURIComponent(botName)}?limit=${limit}&offset=${offset}`,
    { headers: authHeaders() },
  ).then(jsonOrThrow<Message[]>);
}

export function getBots(): Promise<Bot[]> {
  return fetch("/api/bots", { headers: authHeaders() }).then(jsonOrThrow<Bot[]>);
}

export interface CommandResponse {
  message_id: number;
  status: string;
}

export function postCommand(
  threadId: string,
  trigger: string,
  args: string,
): Promise<CommandResponse> {
  return fetch("/api/command", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ thread_id: threadId, trigger, args }),
  }).then(jsonOrThrow<CommandResponse>);
}

export interface PushSubscriptionPayload {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export function subscribePush(sub: PushSubscriptionPayload): Promise<unknown> {
  return fetch("/api/push/subscribe", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(sub),
  }).then(jsonOrThrow);
}

export function unsubscribePush(endpoint: string): Promise<unknown> {
  return fetch("/api/push/unsubscribe", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ endpoint }),
  }).then(jsonOrThrow);
}

export const API_TOKEN = TOKEN;
