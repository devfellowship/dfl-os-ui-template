# dfl-os-ui-template

A minimal web UI for talking to whatever AI is installed on a DFLOS box.

Three panels, nothing else: **sessions**, **chat**, **terminal**.

This is a template. Fork it, add your product on top, and leave the bridge alone.

---

## What this is, architecturally

DFLOS does not expose an HTTP or WebSocket API. Its harness contract
(`dfl-os-installer/drivers/harness.md`) is a single blocking CLI turn:

```
echo '<user text>' | /opt/dflos/modules/harness/drivers/codex.py --session <id>
```

stdout is the final assistant reply. Exit `0` is a normal turn, exit `1` is a
handled failure whose reply is prefixed with `⚠️`, exit `2` means empty input.

So this repo is **a channel bridge**, structurally the same as the telegram and
whatsapp bridges that ship with the installer. It adds a `web` channel:

```
browser ──WebSocket──> Node bridge ──spawn──> harness driver ──> your LLM
                            │
                            └──node-pty──> tmux shell
```

Because it is a bridge and not a client of some engine, it owns two things
DFLOS has no API for: the **session list / transcripts** (rendered from its own
JSON files under `$DFLOS_HOME/.memory/ui`) and the **terminal** (node-pty).

Session keys are namespaced `web-<uuid>`, mirroring `tg-` and `wa-`. Sharing a
key across channels would splice two unrelated conversations into one thread.

---

## Quickstart

```bash
npm install
cp .env.example .env      # point DFLOS_HOME at your install
npm run dev               # bridge on :7801, UI on :5173
```

For a single-process deployment:

```bash
npm run build
npm start                 # serves dist/ and /ws from one port
```

Open `http://127.0.0.1:7801`.

---

## Configuration

Everything is server-side (`process.env`). See `.env.example` for the full list.
Nothing is read through `import.meta.env`, so no configuration value can leak
into the browser bundle.

| Variable | Default | Purpose |
| --- | --- | --- |
| `DFLOS_HOME` | `/opt/dflos` | Root of the DFLOS install |
| `DFLOS_HARNESS_CMD` | *(probed)* | Explicit driver path; overrides probing |
| `DFLOS_LLM_DRIVER` | *(unset)* | Lane preference when probing (`codex`, `openrouter`) |
| `DFLOS_UI_HARNESS_WAIT_TIMEOUT` | `420` | Seconds for one turn — see below |
| `DFLOS_UI_PORT` / `DFLOS_UI_HOST` | `7801` / `127.0.0.1` | Bind address |
| `DFLOS_UI_ALLOW_REMOTE` | `0` | Required to bind off loopback |
| `DFLOS_UI_ALLOWED_ORIGINS` | *(empty)* | Extra browser origins for the WebSocket |
| `DFLOS_UI_TERMINAL` | `1` | Set `0` to drop the terminal panel |

**On the timeout.** `DFLOS_UI_HARNESS_WAIT_TIMEOUT` is deliberately a different
variable from the driver's own `DFLOS_HARNESS_TIMEOUT` (300s) and deliberately
larger than it. On the whatsapp bridge these two once shared a name with
mismatched defaults, so the outer wrapper killed still-productive turns before
the driver's own timeout, retry and error classification could run. Keep the
outer bound above the inner one.

---

## Security posture

This bridge has **no authentication by design** and it can spawn a shell. Treat
it as a local tool, not a service.

- **Loopback by default.** The server refuses to start on a non-loopback host
  unless `DFLOS_UI_ALLOW_REMOTE=1` is set, and prints the SSH tunnel command
  instead. To reach a remote box, tunnel it:
  `ssh -N -L 7801:127.0.0.1:7801 user@box`.
- **Origin allowlist on the WebSocket.** A WS upgrade is not subject to the
  same-origin policy, so without this check any page the operator visits could
  open `ws://127.0.0.1:7801` and drive the terminal — drive-by RCE. Only
  loopback origins (plus `DFLOS_UI_ALLOWED_ORIGINS`) are accepted.
- **Host pinning.** Blocks DNS rebinding, which carries an attacker Origin *and*
  an attacker Host and would otherwise slip past the Origin check.
- **Strict id validation.** Session ids must match the UUID shape this server
  mints, because the id lands in both a filesystem path and the harness session
  key. Terminal ids are `[A-Za-z0-9_-]{1,32}`.
- **One turn per session.** Concurrent turns on one key would interleave into
  the same upstream thread.

If you put this behind a reverse proxy, put authentication in the proxy and add
your public origin to `DFLOS_UI_ALLOWED_ORIGINS`.

---

## What was deliberately left out

Phase 1 is the bare chat. No agent picker, no thinking-level selector, no MCP
connection UI, no conversation compaction, no token metering, no auth, no
learning features. If you need one of those, add it in your fork — the point of
this repo is that there is nothing to strip out first.

Streaming is the one omission that is not a choice: the driver returns the whole
reply at the end of the turn, so there is nothing to stream today. The protocol
reserves a `turn-delta` message (`shared/protocol.ts`) so that adding a
streaming driver later is an additive server change rather than a breaking
change for every fork.

---

## Layout

```
shared/protocol.ts   wire contract, single source of truth for both sides
server/              the bridge: harness spawn, sessions, pty, origin guards
src/                 the SPA (atoms / molecules / organisms / pages)
```

`npm run verify` runs lint, typecheck, tests and build.
