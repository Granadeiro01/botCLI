import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { postCommand } from "./api";
import { useCommandBar } from "./CommandBarContext";
import type { Message } from "./types";

interface Props {
  threadId: string | null;
  onOptimistic: (m: Message) => void;
}

export function CommandBar({ threadId, onOptimistic }: Props) {
  const { pending, setPending } = useCommandBar();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  // Pull in any pending command set by CommandList.
  useEffect(() => {
    if (pending) {
      setText(pending);
      setPending("");
    }
  }, [pending, setPending]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    const raw = text.trim();
    if (!raw.startsWith("/")) {
      // Plain text isn't routable in V1 — surface as a hint.
      alert("V1 only accepts /commands. Tap the menu button for the list.");
      return;
    }
    const spaceAt = raw.indexOf(" ");
    const trigger = spaceAt === -1 ? raw : raw.slice(0, spaceAt);
    const args = spaceAt === -1 ? "" : raw.slice(spaceAt + 1);

    // Optimistic local insert. Negative id sentinel: it'll be replaced when
    // the WS tail delivers the real row.
    onOptimistic({
      id: -Date.now(),
      thread_id: threadId ?? "general",
      direction: "inbound",
      type: "command",
      command_raw: raw,
      payload: raw,
      payload_data: null,
      status: "pending",
      ts: Math.floor(Date.now() / 1000),
      read: 0,
    });

    setBusy(true);
    try {
      await postCommand(threadId ?? "general", trigger, args);
      setText("");
    } catch (err) {
      alert(`command failed: ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="cmdbar" onSubmit={submit}>
      <Link to="/commands" className="cmdmenu" aria-label="command list">
        ☰
      </Link>
      <input
        type="text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="/command args"
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
      />
      <button type="submit" disabled={busy || !text.trim()}>
        {busy ? "…" : "send"}
      </button>
    </form>
  );
}
