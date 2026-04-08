import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getBotFeed } from "./api";
import { createFeedSocket } from "./ws";
import { MessageRow } from "./Feed";
import { CommandBar } from "./CommandBar";
import type { Message } from "./types";

const PAGE = 50;

export function Thread() {
  const { name = "" } = useParams();
  const [messages, setMessages] = useState<Message[]>([]);
  const [offset, setOffset] = useState(0);
  const seenIds = useRef<Set<number>>(new Set());

  useEffect(() => {
    seenIds.current = new Set();
    setOffset(0);
    getBotFeed(name, PAGE, 0).then((rows) => {
      rows.forEach((r) => seenIds.current.add(r.id));
      setMessages(rows);
      setOffset(PAGE);
    });
  }, [name]);

  useEffect(() => {
    return createFeedSocket((msg) => {
      if (msg.thread_id !== name) return;
      if (seenIds.current.has(msg.id)) return;
      seenIds.current.add(msg.id);
      setMessages((prev) => [msg, ...prev]);
    });
  }, [name]);

  const loadMore = useCallback(async () => {
    const next = await getBotFeed(name, PAGE, offset);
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
  }, [name, offset]);

  const handleOptimistic = useCallback(
    (m: Message) => {
      if (m.thread_id !== name) return;
      if (seenIds.current.has(m.id)) return;
      seenIds.current.add(m.id);
      setMessages((prev) => [m, ...prev]);
    },
    [name],
  );

  return (
    <>
      <div className="thread-header">
        <Link to="/" className="back">
          ←
        </Link>
        <h2>{name}</h2>
      </div>
      <div className="feed">
        {messages.map((m) => (
          <MessageRow key={m.id} m={m} />
        ))}
        <button className="loadmore" onClick={loadMore}>
          load older
        </button>
      </div>
      <CommandBar threadId={name} onOptimistic={handleOptimistic} />
    </>
  );
}
