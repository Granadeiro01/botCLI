# botCLI

Self-hosted personal command center. FastAPI server + SQLite message bus + React PWA + process-compose, all running on a Mac Mini M4. Andre drives it from his Android phone over Tailscale.

> **Status:** Phase 1-3 scaffold (infrastructure, FastAPI server, frontend source). Phases 4-7 (bot registration, bus integration, launchd persistence, full bootstrap script) are not yet implemented. This README is a skeleton; the full operations doc is a Phase 7 deliverable.

## Where this lives

```
~/Library/CloudStorage/OneDrive-IESEG/botCLI/
```

OneDrive syncs the whole tree. The `.env.local`, `bus.db`, `.venv/`, `logs/`,
`frontend/dist/`, and `frontend/node_modules/` directories are all gitignored
but they DO sync to OneDrive — that is intentional for backup purposes.
The `REPO=` shorthand below is just for readability in shell snippets.

## Layout

```
$REPO/                       # = ~/Library/CloudStorage/OneDrive-IESEG/botCLI
├── api.py                  # FastAPI server (REST + WebSocket + Web Push + static)
├── init_bus.py             # idempotent SQLite schema creator
├── process-compose.yaml    # process supervisor config
├── bots.yaml               # command registry (empty in this scaffold)
├── requirements.txt        # python deps
├── .env.example            # env template
├── .env.local              # real secrets (gitignored, NOT pushed to GitHub)
├── .venv/                  # project-local python venv (gitignored)
├── logs/                   # per-process log files
├── launchd/                # launchd plist (Phase 6)
└── frontend/               # React PWA (source only — `npm install` + `npm run build` not yet run)
```

## Local smoke test

```sh
REPO="$HOME/Library/CloudStorage/OneDrive-IESEG/botCLI"

# 1. confirm deps installed in the venv
"$REPO/.venv/bin/python" -c "import fastapi, uvicorn, pywebpush, dotenv, yaml, httpx, py_vapid; print('deps ok')"

# 2. initialise the bus
"$REPO/.venv/bin/python" "$REPO/init_bus.py"

# 3. start the API
cd "$REPO" && ./.venv/bin/uvicorn api:app --host 127.0.0.1 --port 8000 --env-file .env.local

# 4. in a second shell
curl -s http://127.0.0.1:8000/api/health
TOKEN=$(grep API_BEARER_TOKEN "$REPO/.env.local" | cut -d= -f2)
curl -s -H "Authorization: Bearer $TOKEN" http://127.0.0.1:8000/api/feed
```

## What's still TODO (next iterations)

- **Phase 4** — audit existing bots, populate `bots.yaml`, add per-bot processes to `process-compose.yaml`
- **Phase 5** — wire bot output handlers to write `type='result'` rows into `bus.db`
- **Phase 6** — install the launchd plist so process-compose survives reboot
- **Phase 7** — expand README, write `bootstrap.sh`, test on a fresh user account
- **brew installs** — `process-compose`, `tailscale`
- **Frontend build** — `cd frontend && npm install && npm run build`
- **Tailscale** — install on Mac Mini and Android phone, capture MagicDNS hostname, replace `localhost` in the smoke test with that hostname
- **`.env.local`** — set `VAPID_CLAIM_EMAIL` to a real email (currently `mailto:andre@example.invalid`)
