import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getBots } from "./api";
import { useCommandBar } from "./CommandBarContext";
import { colorFor } from "./colors";
import type { Bot } from "./types";

export function CommandList() {
  const [bots, setBots] = useState<Bot[]>([]);
  const [query, setQuery] = useState("");
  const { setPending } = useCommandBar();
  const nav = useNavigate();

  useEffect(() => {
    getBots().then(setBots);
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return bots;
    return bots
      .map((b) => ({
        ...b,
        commands: b.commands.filter(
          (c) =>
            c.trigger.toLowerCase().includes(q) ||
            (c.description ?? "").toLowerCase().includes(q),
        ),
      }))
      .filter((b) => b.commands.length > 0);
  }, [bots, query]);

  return (
    <div className="cmdlist">
      <div className="thread-header">
        <button className="back" onClick={() => nav(-1)}>
          ←
        </button>
        <h2>commands</h2>
      </div>
      <input
        className="search"
        placeholder="search…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {filtered.length === 0 && (
        <p className="empty">no bots registered yet — populate bots.yaml</p>
      )}
      {filtered.map((bot) => (
        <section key={bot.name} className="cmdbot">
          <div className="cmdbot-header" style={{ background: colorFor(bot.name) }}>
            <strong>{bot.name}</strong>
            <span>{bot.description}</span>
          </div>
          {bot.commands.map((c) => (
            <button
              key={c.trigger}
              className="cmditem"
              onClick={() => {
                setPending(c.usage || c.trigger);
                nav(-1);
              }}
            >
              <code>{c.trigger}</code>
              <span>{c.description}</span>
              <small>{c.usage}</small>
            </button>
          ))}
        </section>
      ))}
    </div>
  );
}
