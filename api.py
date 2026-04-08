"""botCLI FastAPI server.

Single-file API + WebSocket + Web Push dispatcher + static frontend host.
Reads .env.local at import time. All endpoints under /api/* require a bearer
token; /api/health and /app/* are open.

Spec sections this file implements: Phase 2, steps 4 and 9 of the build plan.
"""

from __future__ import annotations

import asyncio
import json
import os
import sqlite3
import time
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

import httpx
import yaml
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from pywebpush import WebPushException, webpush

# ---------------------------------------------------------------------------
# Config
# ---------------------------------------------------------------------------

ROOT = Path(__file__).resolve().parent
load_dotenv(ROOT / ".env.local")

BUS_PATH = os.environ.get("BUS_PATH", str(ROOT / "bus.db"))
API_BEARER_TOKEN = os.environ["API_BEARER_TOKEN"]
VAPID_PUBLIC_KEY = os.environ["VAPID_PUBLIC_KEY"]
VAPID_PRIVATE_KEY = os.environ["VAPID_PRIVATE_KEY"]
VAPID_CLAIM_EMAIL = os.environ["VAPID_CLAIM_EMAIL"]
PROCESS_COMPOSE_API = os.environ.get("PROCESS_COMPOSE_API", "http://localhost:8080")

BOTS_YAML_PATH = ROOT / "bots.yaml"
FRONTEND_DIST = ROOT / "frontend" / "dist"

# ---------------------------------------------------------------------------
# DB helper
# ---------------------------------------------------------------------------


def get_db() -> sqlite3.Connection:
    con = sqlite3.connect(BUS_PATH, isolation_level=None)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys=ON")
    return con


def row_to_dict(row: sqlite3.Row) -> dict[str, Any]:
    return {k: row[k] for k in row.keys()}


# ---------------------------------------------------------------------------
# bots.yaml loader
# ---------------------------------------------------------------------------


def load_bots() -> dict[str, dict[str, Any]]:
    if not BOTS_YAML_PATH.exists():
        return {}
    with BOTS_YAML_PATH.open() as f:
        data = yaml.safe_load(f) or {}
    if not isinstance(data, dict):
        return {}
    return data


def find_command(bots: dict, trigger: str) -> tuple[str, dict] | None:
    """Return (bot_name, command_dict) for the given trigger, or None."""
    for bot_name, bot in bots.items():
        for cmd in bot.get("commands", []) or []:
            if cmd.get("trigger") == trigger:
                return bot_name, cmd
    return None


def all_triggers(bots: dict) -> list[str]:
    out: list[str] = []
    for bot in bots.values():
        for cmd in bot.get("commands", []) or []:
            t = cmd.get("trigger")
            if t:
                out.append(t)
    return out


# ---------------------------------------------------------------------------
# Web Push dispatch
# ---------------------------------------------------------------------------


def send_push(title: str, body: str) -> None:
    """Send a Web Push notification to every registered subscription.

    Failures are swallowed and logged so a single bad subscription cannot
    crash the API. Removes 404/410 (gone) endpoints from the table.
    """
    payload = json.dumps({"title": title, "body": body})
    con = get_db()
    try:
        rows = con.execute(
            "SELECT id, endpoint, p256dh, auth FROM push_subscriptions"
        ).fetchall()
        for row in rows:
            sub = {
                "endpoint": row["endpoint"],
                "keys": {"p256dh": row["p256dh"], "auth": row["auth"]},
            }
            try:
                webpush(
                    subscription_info=sub,
                    data=payload,
                    vapid_private_key=VAPID_PRIVATE_KEY,
                    vapid_claims={"sub": VAPID_CLAIM_EMAIL},
                )
            except WebPushException as e:
                code = getattr(getattr(e, "response", None), "status_code", None)
                print(f"[push] {row['endpoint'][:60]}... failed: {code} {e}")
                if code in (404, 410):
                    con.execute(
                        "DELETE FROM push_subscriptions WHERE id = ?", (row["id"],)
                    )
            except Exception as e:  # noqa: BLE001
                print(f"[push] unexpected error: {e}")
    finally:
        con.close()


# ---------------------------------------------------------------------------
# Periodic process-compose poller (crash-loop watchdog)
# ---------------------------------------------------------------------------

_restart_counts: dict[str, int] = {}


async def restart_watcher() -> None:
    """Every 60s, poll process-compose and Web-Push if any restart count
    has increased by 2 or more since the previous tick. Tolerates the
    process-compose REST API being absent (returns silently)."""
    async with httpx.AsyncClient(timeout=5.0) as client:
        while True:
            try:
                r = await client.get(f"{PROCESS_COMPOSE_API}/processes")
                if r.status_code == 200:
                    data = r.json()
                    procs = data.get("data") if isinstance(data, dict) else data
                    if isinstance(procs, list):
                        for p in procs:
                            name = p.get("name") or p.get("Name")
                            count = (
                                p.get("restarts")
                                or p.get("Restarts")
                                or p.get("restart_count")
                                or 0
                            )
                            if name is None:
                                continue
                            prev = _restart_counts.get(name, count)
                            if count - prev >= 2:
                                send_push(
                                    "⚠️ botctl",
                                    f"{name} restarted {count} times",
                                )
                            _restart_counts[name] = count
            except Exception as e:  # noqa: BLE001
                # process-compose may not be running yet — fine.
                print(f"[watcher] poll failed: {e}")
            await asyncio.sleep(60)


# ---------------------------------------------------------------------------
# Lifespan
# ---------------------------------------------------------------------------


@asynccontextmanager
async def lifespan(app: FastAPI):
    task = asyncio.create_task(restart_watcher())
    try:
        yield
    finally:
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass


# ---------------------------------------------------------------------------
# App + middleware
# ---------------------------------------------------------------------------

app = FastAPI(title="botctl", lifespan=lifespan)


@app.middleware("http")
async def bearer_auth(request: Request, call_next):
    path = request.url.path
    if path == "/api/health" or path.startswith("/app") or path == "/":
        return await call_next(request)
    if not path.startswith("/api/"):
        return await call_next(request)
    header = request.headers.get("authorization") or ""
    expected = f"Bearer {API_BEARER_TOKEN}"
    if header != expected:
        return JSONResponse({"detail": "unauthorized"}, status_code=401)
    return await call_next(request)


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------


@app.get("/")
async def root_redirect():
    return RedirectResponse("/app/")


@app.get("/api/health")
async def health():
    return {"status": "ok", "ts": int(time.time())}


@app.get("/api/feed")
async def feed(limit: int = 50, offset: int = 0):
    con = get_db()
    try:
        rows = con.execute(
            "SELECT * FROM messages ORDER BY ts DESC, id DESC LIMIT ? OFFSET ?",
            (limit, offset),
        ).fetchall()
    finally:
        con.close()
    return [row_to_dict(r) for r in rows]


@app.get("/api/feed/{bot_name}")
async def feed_for_bot(bot_name: str, limit: int = 50, offset: int = 0):
    con = get_db()
    try:
        rows = con.execute(
            "SELECT * FROM messages WHERE thread_id = ? ORDER BY ts DESC, id DESC LIMIT ? OFFSET ?",
            (bot_name, limit, offset),
        ).fetchall()
    finally:
        con.close()
    return [row_to_dict(r) for r in rows]


@app.get("/api/bots")
async def bots():
    bots_yaml = load_bots()

    pc_status: dict[str, dict] = {}
    try:
        async with httpx.AsyncClient(timeout=2.0) as client:
            r = await client.get(f"{PROCESS_COMPOSE_API}/processes")
            if r.status_code == 200:
                data = r.json()
                procs = data.get("data") if isinstance(data, dict) else data
                if isinstance(procs, list):
                    for p in procs:
                        name = p.get("name") or p.get("Name")
                        if name:
                            pc_status[name] = p
    except Exception as e:  # noqa: BLE001
        print(f"[bots] process-compose unreachable: {e}")

    con = get_db()
    out = []
    try:
        for name, meta in bots_yaml.items():
            row = con.execute(
                "SELECT MAX(ts) AS ts FROM messages WHERE thread_id = ?", (name,)
            ).fetchone()
            last_ts = row["ts"] if row and row["ts"] is not None else None
            pc = pc_status.get(name, {})
            out.append(
                {
                    "name": name,
                    "description": meta.get("description"),
                    "tags": meta.get("tags", []),
                    "status": pc.get("status") or pc.get("Status"),
                    "restarts": pc.get("restarts")
                    or pc.get("Restarts")
                    or pc.get("restart_count")
                    or 0,
                    "last_message_ts": last_ts,
                    "commands": meta.get("commands", []),
                }
            )
    finally:
        con.close()
    return out


class CommandIn(BaseModel):
    thread_id: str
    trigger: str
    args: str = ""


@app.post("/api/command")
async def command(body: CommandIn):
    bots_yaml = load_bots()
    found = find_command(bots_yaml, body.trigger)
    if found is None:
        raise HTTPException(
            status_code=404,
            detail={
                "error": "unknown trigger",
                "trigger": body.trigger,
                "valid_triggers": all_triggers(bots_yaml),
            },
        )
    bot_name, cmd = found
    native_template = cmd.get("native") or ""
    native = native_template.replace("{args}", body.args)

    command_raw = body.trigger + (" " + body.args if body.args else "")

    con = get_db()
    try:
        cur = con.execute(
            "INSERT INTO messages (thread_id, direction, type, command_raw, payload, status) "
            "VALUES (?, 'inbound', 'command', ?, ?, 'pending')",
            (bot_name, command_raw, command_raw),
        )
        message_id = cur.lastrowid
    finally:
        con.close()

    env = os.environ.copy()
    env["BOTCTL_MSG_ID"] = str(message_id)
    env["BUS_PATH"] = BUS_PATH

    # Fire-and-forget. Bot's own stdout/stderr is owned by process-compose
    # logs (or the bot's own log_location), not by us.
    await asyncio.create_subprocess_shell(
        native,
        env=env,
        stdout=asyncio.subprocess.DEVNULL,
        stderr=asyncio.subprocess.DEVNULL,
    )

    con = get_db()
    try:
        con.execute(
            "UPDATE messages SET status = 'running' WHERE id = ?", (message_id,)
        )
    finally:
        con.close()

    return {"message_id": message_id, "status": "running"}


class PushSubscriptionIn(BaseModel):
    endpoint: str
    keys: dict[str, str]


@app.post("/api/push/subscribe")
async def push_subscribe(sub: PushSubscriptionIn):
    p256dh = sub.keys.get("p256dh", "")
    auth = sub.keys.get("auth", "")
    con = get_db()
    try:
        con.execute(
            "INSERT INTO push_subscriptions (endpoint, p256dh, auth) "
            "VALUES (?, ?, ?) "
            "ON CONFLICT(endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth",
            (sub.endpoint, p256dh, auth),
        )
    finally:
        con.close()
    return {"status": "subscribed"}


class PushUnsubscribeIn(BaseModel):
    endpoint: str


@app.post("/api/push/unsubscribe")
async def push_unsubscribe(body: PushUnsubscribeIn):
    con = get_db()
    try:
        con.execute("DELETE FROM push_subscriptions WHERE endpoint = ?", (body.endpoint,))
    finally:
        con.close()
    return {"status": "unsubscribed"}


# ---------------------------------------------------------------------------
# WebSocket — bus tail + result push notifications
# ---------------------------------------------------------------------------


@app.websocket("/ws")
async def ws(websocket: WebSocket):
    # Bearer auth via query param (?token=...) since browsers cannot set
    # Authorization headers on WebSocket handshakes.
    token = websocket.query_params.get("token")
    if token != API_BEARER_TOKEN:
        await websocket.close(code=1008)
        return

    await websocket.accept()
    last_ts = int(time.time())
    last_id = 0
    # Seed last_id from current max so we don't replay history on connect.
    con = get_db()
    try:
        row = con.execute("SELECT COALESCE(MAX(id), 0) AS m FROM messages").fetchone()
        last_id = row["m"]
    finally:
        con.close()

    try:
        while True:
            con = get_db()
            try:
                rows = con.execute(
                    "SELECT * FROM messages WHERE id > ? ORDER BY id ASC",
                    (last_id,),
                ).fetchall()
            finally:
                con.close()
            for r in rows:
                d = row_to_dict(r)
                await websocket.send_text(json.dumps(d))
                last_id = d["id"]
                # Push notify on every outbound result.
                if d.get("direction") == "outbound" and d.get("type") == "result":
                    payload = (d.get("payload") or "")[:200]
                    send_push(d.get("thread_id") or "botctl", payload)
            await asyncio.sleep(0.5)
            _ = last_ts  # silence unused (kept for future per-ts queries)
    except WebSocketDisconnect:
        return
    except Exception as e:  # noqa: BLE001
        print(f"[ws] error: {e}")
        try:
            await websocket.close()
        except Exception:
            pass


# ---------------------------------------------------------------------------
# Static frontend (mounted last so /api/* and /ws win)
# ---------------------------------------------------------------------------

if FRONTEND_DIST.exists():
    app.mount("/app", StaticFiles(directory=str(FRONTEND_DIST), html=True), name="app")
