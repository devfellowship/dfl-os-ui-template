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
npm run build             # builds the SPA into dist/ AND the server into dist-server/
npm start                 # serves dist/ and /ws from one port
```

Open `http://127.0.0.1:7801`.

`npm start` runs plain `node` against the compiled server, so a production box
can drop the devDependencies:

```bash
npm ci
npm run build
npm ci --omit=dev
npm start
```

To put this on a real box as a service, read
[Deploy on a DFLOS box](#deploy-on-a-dflos-box).

---

## Configuration

Everything is server-side (`process.env`). See `.env.example` for the full list.
Nothing is read through `import.meta.env`, so no configuration value can leak
into the browser bundle.

| Variable | Default | Purpose |
| --- | --- | --- |
| `DFLOS_HOME` | `/opt/dflos` | Root of the DFLOS install |
| `DFLOS_HARNESS_CMD` | *(resolved)* | Explicit driver path; wins over every other rule |
| `DFLOS_LLM_DRIVER` | *(unset)* | Lane override (`codex`, `openrouter`); wins over the config file |
| `DFLOS_UI_HARNESS_WAIT_TIMEOUT` | `420` | Seconds for one turn — see below |
| `DFLOS_UI_PORT` / `DFLOS_UI_HOST` | `7801` / `127.0.0.1` | Bind address |
| `DFLOS_UI_ALLOW_REMOTE` | `0` | Required to bind off loopback. **The bind only** |
| `DFLOS_UI_ALLOWED_HOSTS` | *(empty)* | Host header values this server answers, beyond loopback |
| `DFLOS_UI_ALLOWED_ORIGINS` | *(empty)* | Extra browser origins for the WebSocket |
| `DFLOS_UI_TERMINAL` | `1` | Set `0` to drop the terminal panel |

The bridge also reads `llm_provider.driver` from `$DFLOS_HOME/dflos.config.yaml`
when neither `DFLOS_HARNESS_CMD` nor `DFLOS_LLM_DRIVER` is set. See
[the lane](#the-lane-which-llm-answers).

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
  `ssh -N -L 7801:127.0.0.1:7801 user@box`. A reverse proxy on the same box
  needs none of this: it reaches `127.0.0.1` already.
- **Origin allowlist on the WebSocket.** A WS upgrade is not subject to the
  same-origin policy, so without this check any page the operator visits could
  open `ws://127.0.0.1:7801` and drive the terminal — drive-by RCE. Only
  loopback origins (plus `DFLOS_UI_ALLOWED_ORIGINS`) are accepted.
- **Host pinning.** Blocks DNS rebinding, which carries an attacker Origin *and*
  an attacker Host and would otherwise slip past the Origin check. Loopback is
  always accepted. Every other name must appear in `DFLOS_UI_ALLOWED_HOSTS`.
- **Strict id validation.** Session ids must match the UUID shape this server
  mints, because the id lands in both a filesystem path and the harness session
  key. Terminal ids are `[A-Za-z0-9_-]{1,32}`.
- **One turn per session.** Concurrent turns on one key would interleave into
  the same upstream thread.

If you put this behind a reverse proxy, put authentication in the proxy. Add
your public origin to `DFLOS_UI_ALLOWED_ORIGINS` and your public host to
`DFLOS_UI_ALLOWED_HOSTS`. [Deploy on a DFLOS box](#deploy-on-a-dflos-box) gives
two complete recipes.

---

## Deploy on a DFLOS box

The Quickstart above assumes a developer machine. A real DFLOS box is different.
This section records what the first production install of this template gave
us. Every fact below is measured on a real DFLOS box that installs DFLOS at
`/opt/dflos`.

`deploy/` holds a reference systemd unit and the install steps.

### Prerequisites

A DFLOS box ships Node, `python3` and `git`. It does not ship a build
toolchain. The measured box had Node `v24.19.0`, npm `11.17.0`, `python3` and
`git`. It had no `tmux`, no `make` and no `g++`.

| Package | Why the bridge wants it | What you lose without it |
| --- | --- | --- |
| Node `>=20.19` | Runs the bridge and builds the SPA | Everything. The build stops too |
| `python3` | The harness driver is a Python CLI | Every chat turn. The bridge answers `⚠️` |
| `make`, `g++` | `node-pty` is a native module and it compiles at install | The terminal panel. It disables itself and it names the reason in the start log |
| `tmux` | The shell attaches to a named tmux session | The shell on each browser reload. A reload starts a new shell, and the work in the old one is gone |

Install them first:

```bash
sudo apt-get install -y build-essential python3 tmux
```

`build-essential` supplies both `make` and `g++`.

**`node-pty` fails quietly.** It is an `optionalDependency`. `npm ci` prints the
build error and then continues with exit code 0. The bridge catches the missing
module and it disables the terminal panel. The chat still works. So a green
install is NOT evidence that the terminal works. Read the start log instead:

```
[dflos-ui] terminal: off (node-pty unavailable: Cannot find module 'node-pty')
```

Install `build-essential`, then run `npm ci` again, to repair it.

**`npm ci` no longer runs the install script of a dependency.** npm 11.17 holds
those scripts behind `allow-scripts`. `esbuild` and `node-pty` both print the
warning during a normal install. Both packages work anyway today: `node-pty`
1.1.0 ships a prebuilt `pty.node`, and the esbuild binary arrives inside the
`@esbuild/linux-x64` package. **That is luck, and not design.** A later npm, or
a release with no prebuild for your platform, breaks the terminal panel on a box
that had a working one.

The start log cannot tell you which of the two happened. `terminal: off` reads
the same for a panel you disabled on purpose and for a panel with a broken
native module. So assert the install instead of trusting the exit code:

```bash
npm run doctor
```

`scripts/check-install.mjs` loads `node-pty` in a real Node process, and it runs
the esbuild binary. It separates the three states: *not installed* is a warning,
*installed but it does not load* is a failure with a repair command, and *absent
after `npm ci --omit=dev`* is normal. It exits 1 only on a failure. It also
reports Node, `python3` and `tmux`. Run it after each `npm ci`.

`npm run verify` does NOT run this check, on purpose. `verify` tests the source
of this repository, and it must pass on a workstation with no build toolchain.
`doctor` tests the box.

**`tmux` also fails quietly**, and in the other direction. The bridge starts a
plain `$SHELL` when `tmux` is absent. The panel looks correct. The shell dies on
the next browser reload, and the work in it dies with it. With `tmux` the bridge
runs `tmux new-session -A`, so a reload attaches to the same shell.

### Running as a non-root service user

The terminal panel spawns a shell, and that shell holds every permission of the
user that runs the bridge. So a real install runs the bridge as a dedicated
non-root user. The reference unit does this.

A DFLOS box usually runs its telegram or whatsapp bridge as `root`. The files
that all bridges share therefore belong to `root` already. A new non-root user
then meets three ownership traps.

🚨 **All three traps degrade the product. None of them prints an error.** The
page loads. The answers come back. The defect looks like a model problem for
hours. That silence is the whole cost, so check the three before you call the
install done.

| Trap | The symptom you see | The cause |
| --- | --- | --- |
| `$DFLOS_HOME/.memory/harness/codex-threads` is not writable | The agent forgets the previous turn, on every turn | The driver cannot persist the thread id, so it opens a new thread |
| `$DFLOS_HOME/.memory` is not traversable | The session list is empty, and it stays empty | `stateDir()` falls back to the HOME of the service user |
| One `CODEX_HOME` for two service users | The bridge stops to answer, hours after a correct install | A token refresh rewrote `auth.json` for one user only |

#### 1. The thread directory must be writable

The harness driver keeps the continuity of a conversation in one file per
session key, under `$DFLOS_HOME/.memory/harness/codex-threads`. The driver
cannot write that file when the directory belongs to another user. It then
starts a brand-new thread for every turn.

Nothing reports this. The chat works. The reply arrives. The agent has no memory
of the turn before it. On the measured box that directory was `root:root`, mode
`0755`, so the service user could read it and could not write it.

#### 2. The parent directory must be traversable

`stateDir()` prefers `$DFLOS_HOME/.memory/ui`, and it falls back to
`~/.dflos-ui`. A parent directory with mode `0700` blocks the preferred path,
even when `.memory/ui` itself has the correct owner. On the measured box
`.memory` was `drwx------ root:root`.

The fallback follows the HOME of the process, so it also moves the transcripts
when you change `User=`. The files are safe. The UI reads a different directory,
and the session list looks empty.

The bridge now names its state directory in the start log, and it warns when it
uses the fallback:

```
[dflos-ui] state: /home/dflos-ui/.dflos-ui (FALLBACK)
[dflos-ui] WARNING: /opt/dflos/.memory/ui is not usable (EACCES: permission denied, mkdir ...).
```

#### 3. Two bridges must not share one `CODEX_HOME`

This trap applies to the `codex` lane. codex rewrites `auth.json` inside
`CODEX_HOME` on each token refresh, and it writes that file as the user that
runs the refresh. Two bridges that run as two different users against one
`CODEX_HOME` therefore take the file from each other. The first refresh after
the install locks the other user out.

**Say it plainly: a shared `CODEX_HOME` looks correct on day one.** The token in
the file is still valid, and both bridges answer. The failure arrives hours
later, and it looks like an unrelated outage.

Two safe choices exist. Give the web bridge its own `CODEX_HOME`, and log in
once inside it. Or run both bridges as the same user.

#### The install-time checklist

```bash
SERVICE_USER=dflos-ui

# 1. The bridge writes its own transcripts here.
sudo install -d -o "$SERVICE_USER" -g "$SERVICE_USER" /opt/dflos/.memory/ui

# 2. The harness driver persists one thread file per session key here.
sudo install -d -o "$SERVICE_USER" -g "$SERVICE_USER" \
  /opt/dflos/.memory/harness/codex-threads

# 3. The service user must walk THROUGH the parent of both directories.
sudo chgrp "$SERVICE_USER" /opt/dflos/.memory
sudo chmod g+rx /opt/dflos/.memory
```

Prove each one as the service user, and not as `root`. `root` passes every
permission check, so a check as `root` proves nothing:

```bash
sudo -u dflos-ui test -w /opt/dflos/.memory/ui && echo "ui ok"
sudo -u dflos-ui test -w /opt/dflos/.memory/harness/codex-threads && echo "threads ok"
```

Then keep `User=` stable in the unit file.

### The lane: which LLM answers

The bridge spawns a harness driver. It resolves that driver in four steps and it
stops at the first step that answers:

1. `DFLOS_HARNESS_CMD` — an explicit path to a driver file.
2. `DFLOS_LLM_DRIVER` — a lane name (`codex` or `openrouter`).
3. `llm_provider.driver` in `$DFLOS_HOME/dflos.config.yaml`.
4. A probe of `$DFLOS_HOME/modules/harness/drivers`.

Step 3 is new. The measured box needs it. That box declares
`driver: codex-subscription` in its config file, and it sets `DFLOS_LLM_DRIVER`
nowhere — not in the systemd unit, not in the environment file, not in the
shell. Both `codex.py` and `openrouter.py` exist under its driver directory. So
the probe alone selected `openrouter`, and every turn came from the wrong
provider with the wrong credential.

The reader adds no YAML dependency. It reads one key. It strips the comments
from each line before it matches, and it stays inside the `llm_provider:` block.
Both rules are load-bearing on the real file: the `harness:` block above carries
its own `driver:` key, and the `llm_provider:` block documents its alternatives
in comments that contain the literal text `driver: claude-code-subscription`.

A `-subscription` suffix names the authentication mode, not the driver file. The
reader drops it, so `codex-subscription` selects the `codex` lane. A value with
no matching lane falls through to the probe. A missing config file also falls
through. Neither case raises an error.

To override the config file, set the lane in the environment file:

```bash
DFLOS_LLM_DRIVER=codex
```

Confirm the result in the start log. It prints the driver it chose:

```
[dflos-ui] harness: /opt/dflos/modules/harness/drivers/codex.py
```

### Behind a reverse proxy

⚠️ **This is a breaking configuration change in `0.1.0`.**
`DFLOS_UI_ALLOW_REMOTE=1` used to accept every `Host` header. It no longer does.
It now governs the bind, and nothing else. Name your public host instead:

```bash
DFLOS_UI_ALLOWED_HOSTS=dflos.example.com
```

The two variables answer two different questions. `DFLOS_UI_ALLOW_REMOTE` answers
"may the socket bind off loopback". `DFLOS_UI_ALLOWED_HOSTS` answers "which names
may address this server". One switch used to answer both. That fused pair made a
proxy deployment impossible to do safely: the operator had to disable the
DNS-rebinding guard for every name to make one name work.

**The bind stays on loopback in both recipes below.** The proxy runs on the same
box. It reaches `127.0.0.1:7801` directly. So leave `DFLOS_UI_HOST=127.0.0.1`,
and leave `DFLOS_UI_ALLOW_REMOTE` unset.

**Two guards must both pass.** The `Host` header must appear in
`DFLOS_UI_ALLOWED_HOSTS`. The browser `Origin` must appear in
`DFLOS_UI_ALLOWED_ORIGINS`. A proxy that forwards the public name sends the
public name in both. A missing entry answers `403 Forbidden host`, and the
WebSocket upgrade answers `403` with no body.

#### Recipe 1 — Caddy

```
dflos.example.com {
	basic_auth {
		operator $2a$14$REPLACE_WITH_A_REAL_BCRYPT_HASH
	}
	reverse_proxy 127.0.0.1:7801
}
```

Run `caddy hash-password` to make the hash. Caddy v2.8 and later spell the
directive `basic_auth`; earlier versions spell it `basicauth`. Caddy forwards
the original `Host` header, and it upgrades the WebSocket, with no extra
configuration.

```bash
DFLOS_UI_HOST=127.0.0.1
DFLOS_UI_PORT=7801
DFLOS_UI_ALLOWED_HOSTS=dflos.example.com
DFLOS_UI_ALLOWED_ORIGINS=https://dflos.example.com
```

#### Recipe 2 — Cloudflare Tunnel

```yaml
tunnel: <tunnel-uuid>
credentials-file: /etc/cloudflared/<tunnel-uuid>.json

ingress:
  - hostname: dflos.example.com
    service: http://127.0.0.1:7801
  - service: http_status:404
```

Put a Cloudflare Access application on `dflos.example.com`. Give it a policy
that names your own identity. `cloudflared` forwards the original `Host` header,
and it proxies the WebSocket, with no extra configuration.

```bash
DFLOS_UI_HOST=127.0.0.1
DFLOS_UI_PORT=7801
DFLOS_UI_ALLOWED_HOSTS=dflos.example.com
DFLOS_UI_ALLOWED_ORIGINS=https://dflos.example.com
```

`cloudflared` can also rewrite the `Host` header to the origin address:

```yaml
    originRequest:
      httpHostHeader: 127.0.0.1:7801
```

That rewrite makes `DFLOS_UI_ALLOWED_HOSTS` unnecessary, because the bridge then
sees loopback. `DFLOS_UI_ALLOWED_ORIGINS` stays necessary: the browser still
sends the public origin.

### Authentication is the proxy's job, and it is mandatory

This bridge has no authentication, and its terminal panel is a shell. Anybody
who reaches the page gets a shell on the box, as the service user. So the proxy
must authenticate every request. Recipe 1 uses HTTP basic auth. Recipe 2 uses
Cloudflare Access.

Set `DFLOS_UI_TERMINAL=0` to drop the terminal panel. That reduces the exposure.
It does not remove it: the chat panel still drives an agent with write access to
the box.

Never publish this bridge without authentication in front of it.

### Measured on a real install

These lines record the first production install of this template. They are
confirmations, and not instructions.

- **The compiled path works end to end.** `npm ci`, `npm run build`,
  `npm ci --omit=dev`, `npm start`, and then a real agent turn through the
  harness driver.
- **The `Host` allowlist works behind a real proxy.** A reverse proxy and a
  Cloudflare Tunnel both forward the public name. The correct `Host` answers
  `200`. A wrong `Host` answers `403`.
- **A 4 GB box builds the SPA with no OOM kill.** The peak left about 2.2 GB
  free. Below 4 GB, build on another machine and copy `dist/` and
  `dist-server/`.
- **The config file selected the lane.** That box sets `DFLOS_LLM_DRIVER`
  nowhere. Step 3 of the resolution read `llm_provider.driver` and it selected
  `codex.py`.

**One defect survived every check that a shell can do.** The terminal panel
never opened, for anybody. The SPA mints a 36-character `crypto.randomUUID()`,
and the server accepted 32 characters. It then refused the request with a bare
`return`, so the panel waited for a frame that never arrived.

Every diagnostic said the terminal was healthy. The start log said
`terminal: on`. `node-pty` loaded. `tmux` ran. A pty spawned correctly when a
script called it directly. The defect lived between the two sides of the wire
contract, and only a real browser session showed it.

The fix is in this template: the bound now fits the id the client mints, and
both refusals answer with a `term-exit` frame that the panel renders. The
lesson survives the fix. **Make the last step of an install a browser step.**
Open the page, send one message, and type one command in the terminal panel.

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
deploy/              reference systemd unit and the install steps
scripts/             check-install.mjs, the post-install assertion (npm run doctor)
dist/                build output: the SPA          (git-ignored)
dist-server/         build output: the bridge       (git-ignored)
```

`npm run build` writes both output directories. `npm start` runs
`dist-server/server/index.js` with plain `node`, so a production install needs
no devDependency. `npm run dev` still runs the TypeScript through `tsx`.

`package.json` declares `"engines": { "node": ">=20.19" }`. Node 18 reached end
of life, and 20.19 is the floor that the next major of Vite requires. The
measured DFLOS box runs Node 24, and CI runs the Node 20 line, so both sit above
that floor.

`npm run verify` runs lint, typecheck, tests and build. It checks the source.

`npm run doctor` checks the box: the Node version, `python3`, `tmux`, and
whether `node-pty` and `esbuild` really load. Run it on a real install, after
each `npm ci`.
