# Deploy files

A reference systemd unit for the bridge. It is generic. Edit the placeholders.

Read the "Deploy on a DFLOS box" section of the root `README.md` first. It
covers the prerequisites, the LLM lane and the reverse proxy.

## Install

Build the app first. `npm start` runs compiled JavaScript, so the build must
run before the service starts.

```bash
sudo useradd --system --home /opt/dflos-ui --shell /bin/bash dflos-ui
sudo git clone https://github.com/devfellowship/dfl-os-ui-template /opt/dflos-ui
cd /opt/dflos-ui
sudo -u dflos-ui npm ci
sudo -u dflos-ui npm run doctor
sudo -u dflos-ui npm run build
sudo -u dflos-ui npm ci --omit=dev
sudo -u dflos-ui npm run doctor
```

`npm run doctor` asserts what `npm ci` no longer proves. npm 11.17 holds the
install script of a dependency behind `allow-scripts`, so a green `npm ci` is
not evidence that `node-pty` loads. Run the check as the SERVICE USER, and run
it again after `npm ci --omit=dev`.

Give the service user access to the three directories it shares with the other
DFLOS bridges. Read "Running as a non-root service user" in the root `README.md`
first: each of these three failures is silent, and each one degrades the product
instead of stopping it.

```bash
# The bridge writes its own transcripts here. Without this the bridge writes to
# ~/.dflos-ui, and the session list looks empty.
sudo install -d -o dflos-ui -g dflos-ui /opt/dflos/.memory/ui

# The harness driver persists thread continuity here. Without this the agent
# forgets the previous turn, on every turn.
sudo install -d -o dflos-ui -g dflos-ui /opt/dflos/.memory/harness/codex-threads

# The service user must walk THROUGH the parent. A mode of 0700 on .memory
# blocks both paths above, even when both have the correct owner.
sudo chgrp dflos-ui /opt/dflos/.memory
sudo chmod g+rx /opt/dflos/.memory
```

Prove it as the service user. A check as `root` proves nothing, because `root`
passes every permission check:

```bash
sudo -u dflos-ui test -w /opt/dflos/.memory/ui && echo "ui ok"
sudo -u dflos-ui test -w /opt/dflos/.memory/harness/codex-threads && echo "threads ok"
```

Write the environment file.

```bash
sudo install -d /etc/dflos-ui
sudo cp /opt/dflos-ui/.env.example /etc/dflos-ui/dflos-ui.env
sudo nano /etc/dflos-ui/dflos-ui.env
```

Install the unit.

```bash
sudo cp /opt/dflos-ui/deploy/dflos-ui.service /etc/systemd/system/
sudo nano /etc/systemd/system/dflos-ui.service
sudo systemctl daemon-reload
sudo systemctl enable --now dflos-ui
```

## What to edit

| Line | What to put there |
| --- | --- |
| `User=` / `Group=` | The service account. The terminal panel spawns a shell as this user. |
| `WorkingDirectory=` | The directory that holds the checkout. |
| `EnvironmentFile=` | The path of your environment file. |
| `Environment=DFLOS_HOME=` | The root of the DFLOS install. |
| `Environment=CODEX_HOME=` | A directory for THIS user, when another bridge on the box also uses the codex lane. |
| `ExecStart=` | The absolute path of `node`, then `<WorkingDirectory>/dist-server/server/index.js`. |

Run `command -v node` to find the path of `node`. A box that uses `nvm` or
`fnm` keeps `node` under the home directory of a user, and systemd does not
read the shell profile that puts it on `PATH`.

## Verify

```bash
systemctl status dflos-ui
journalctl -u dflos-ui -n 30
curl -s http://127.0.0.1:7801/healthz
```

The start log prints four lines. Read all four:

```
[dflos-ui] http://127.0.0.1:7801
[dflos-ui] harness: /opt/dflos/modules/harness/drivers/codex.py
[dflos-ui] terminal: on
[dflos-ui] state: /opt/dflos/.memory/ui
```

The second line names the LLM lane the bridge selected. Confirm that it is the
lane you expect. The third line reports the terminal panel, and `off` names the
reason. The fourth line names the transcript directory. A `(FALLBACK)` suffix
plus a `WARNING` means the service user cannot reach `$DFLOS_HOME/.memory`, so
the session list starts empty. Fix the ownership, then restart.

A green start log is not a working install. Finish in a browser, because the
two defects below are invisible to every check a shell can run:

1. Send one message, then send a second one that depends on the first. A reply
   that ignores the first message means the driver cannot write to
   `$DFLOS_HOME/.memory/harness/codex-threads`.
2. Open the terminal panel and type one command. A panel that stays on
   `opening` means the server refused the request from the client.

## Update

```bash
cd /opt/dflos-ui
sudo -u dflos-ui git pull
sudo -u dflos-ui npm ci
sudo -u dflos-ui npm run build
sudo -u dflos-ui npm ci --omit=dev
sudo -u dflos-ui npm run doctor
sudo systemctl restart dflos-ui
```
