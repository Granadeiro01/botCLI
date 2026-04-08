#!/usr/bin/env python3
"""Initialise the botCLI SQLite message bus.

Idempotent: running this against an existing bus.db is a no-op for the schema.
Reads BUS_PATH from the environment, falling back to bus.db next to this file
(so the script works regardless of where the repo is checked out).
"""

import os
import sqlite3
import sys
from pathlib import Path

DEFAULT_PATH = Path(__file__).resolve().parent / "bus.db"

SCHEMA = """
CREATE TABLE IF NOT EXISTS messages (
    id           INTEGER PRIMARY KEY,
    thread_id    TEXT NOT NULL,
    direction    TEXT NOT NULL,        -- 'inbound' (Andre -> bot) or 'outbound' (bot -> Andre)
    type         TEXT NOT NULL,        -- 'command', 'result', 'error', 'critical', 'log'
    command_raw  TEXT,
    payload      TEXT NOT NULL,
    payload_data TEXT,
    status       TEXT DEFAULT 'done',  -- 'pending', 'running', 'done', 'error'
    ts           INTEGER DEFAULT (unixepoch()),
    read         INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS push_subscriptions (
    id         INTEGER PRIMARY KEY,
    endpoint   TEXT NOT NULL UNIQUE,
    p256dh     TEXT NOT NULL,
    auth       TEXT NOT NULL,
    created_at INTEGER DEFAULT (unixepoch())
);

CREATE INDEX IF NOT EXISTS idx_messages_thread ON messages(thread_id, ts DESC);
CREATE INDEX IF NOT EXISTS idx_messages_unread ON messages(read, ts DESC);
CREATE INDEX IF NOT EXISTS idx_messages_type   ON messages(type, ts DESC);
"""


def main() -> int:
    raw = os.environ.get("BUS_PATH")
    path = Path(os.path.expanduser(raw)) if raw else DEFAULT_PATH
    path.parent.mkdir(parents=True, exist_ok=True)

    con = sqlite3.connect(str(path))
    try:
        con.execute("PRAGMA journal_mode=WAL")
        con.executescript(SCHEMA)
        con.commit()
    finally:
        con.close()

    print(f"bus initialized at {path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
