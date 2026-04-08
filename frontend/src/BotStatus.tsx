import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { getBots } from "./api";
import { colorFor } from "./colors";
import type { Bot } from "./types";

function statusColor(s: string | null): string {
  if (!s) return "#777";
  const lower = s.toLowerCase();
  if (lower.includes("run")) return "#81c784";
  if (lower.includes("err") || lower.includes("fail")) return "#e57373";
  if (lower.includes("complet") || lower.includes("done")) return "#4fc3f7";
  return "#aaa";
}

function relativeTime(epoch: number | null): string {
  if (epoch == null) return "—";
  const diff = Math.floor(Date.now() / 1000) - epoch;
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

export function BotStatus() {
  const [bots, setBots] = useState<Bot[]>([]);
  const nav = useNavigate();

  useEffect(() => {
    let alive = true;
    const fetchOnce = () => getBots().then((rows) => alive && setBots(rows));
    fetchOnce();
    const t = window.setInterval(fetchOnce, 30000);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
  }, []);

  return (
    <div className="status">
      <div className="thread-header">
        <button className="back" onClick={() => nav(-1)}>
          ←
        </button>
        <h2>bots</h2>
      </div>
      {bots.length === 0 && (
        <p className="empty">no bots registered yet — populate bots.yaml</p>
      )}
      {bots.map((b) => (
        <Link key={b.name} to={`/bot/${encodeURIComponent(b.name)}`} className="statusrow">
          <span className="badge" style={{ background: colorFor(b.name) }}>
            {b.name}
          </span>
          <span className="dot" style={{ background: statusColor(b.status) }} />
          <span className="statustext">{b.status ?? "unknown"}</span>
          <span className="restarts">{b.restarts} restarts</span>
          <span className="lastts">{relativeTime(b.last_message_ts)}</span>
        </Link>
      ))}
    </div>
  );
}
