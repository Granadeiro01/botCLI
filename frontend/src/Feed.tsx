import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { getFeed } from "./api";
import { createFeedSocket } from "./ws";
import { colorFor } from "./colors";
import type { Message, MessageStatus } from "./types";
import { CommandBar } from "./CommandBar";

const PAGE = 50;

function relativeTime(epoch: number): string {
  const diff = Math.floor(Date.now() / 1000) - epoch;
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

function statusColor(s: MessageStatus): string {
  return (
    {
      pending: "#777",
      running: "#4fc3f7",
      done: "#81c784",
      error: "#e57373",
    } as Record<MessageStatus, string>
  )[s] ?? "#777";
}

export function MessageRow({ m }: { m: Message }) {
  return (
    <div className="row">
      <Link
        to={`/bot/${encodeURIComponent(m.thread_id)}`}
        className="badge"
        style={{ background: colorFor(m.thread_id) }}
      >
        {m.thread_id}
      </Link>
      <div className="body">
        <div className="line">
          <span className="dir">{m.direction === "inbound" ? "↗" : "↙"}</span>
          <span className="payload">{m.payload}</span>
        </div>
        <div className="meta">
          <span className="ts">{relativeTime(m.ts)}</span>
          <span
            className="status"
            style={{ background: statusColor(m.status as MessageStatus) }}
          >
            {m.status}
          </span>
        </div>
      </div>
    </div>
  );
}

export function Feed() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [offset, setOffset] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [, force] = useState(0);
  const seenIds = useRef<Set<number>>(new Set());

  // Initial load
  useEffect(() => {
    getFeed(PAGE, 0).then((rows) => {
      seenIds.current = new Set(rows.map((r) => r.id));
      setMessages(rows);
      setOffset(PAGE);
    });
  }, []);

  // WebSocket tail
  useEffect(() => {
    return createFeedSocket((msg) => {
      if (seenIds.current.has(msg.id)) return;
      seenIds.current.add(msg.id);
      setMessages((prev) => [msg, ...prev]);
    });
  }, []);

  // Re-render every 30s so relative timestamps tick.
  useEffect(() => {
    const t = window.setInterval(() => force((n) => n + 1), 30000);
    return () => window.clearInterval(t);
  }, []);

  const loadMore = useCallback(async () => {
    if (loadingMore) return;
    setLoadingMore(true);
    const next = await getFeed(PAGE, offset);
    setMessages((prev) => {
      const merged = [...prev];
      for (const m of next) {
        if (!seenIds.current.has(m.id)) {
          seenIds.current.add(m.id);
          merged.push(m);
        }
      }
      return merged;
    });
    setOffset(offset + PAGE);
    setLoadingMore(false);
  }, [offset, loadingMore]);

  // Append optimistic / incoming inbound from CommandBar
  const handleOptimistic = useCallback((m: Message) => {
    if (seenIds.current.has(m.id)) return;
    seenIds.current.add(m.id);
    setMessages((prev) => [m, ...prev]);
  }, []);

  return (
    <>
      <div className="feed">
        {messages.map((m) => (
          <MessageRow key={m.id} m={m} />
        ))}
        <button className="loadmore" onClick={loadMore} disabled={loadingMore}>
          {loadingMore ? "loading…" : "load older"}
        </button>
      </div>
      <CommandBar threadId={null} onOptimistic={handleOptimistic} />
    </>
  );
}
