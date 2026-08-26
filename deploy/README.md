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
sudo -u dflos-ui npm run build
sudo -u dflos-ui npm ci --omit=dev
```

Give the service user write access to the transcript directory. If you skip
this step the bridge writes to `~/.dflos-ui` instead, and the sessions of the
previous user disappear from the UI.

```bash
sudo install -d -o dflos-ui -g dflos-ui /opt/dflos/.memory/ui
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

The start log prints three lines. Read all three:

```
[dflos-ui] http://127.0.0.1:7801
[dflos-ui] harness: /opt/dflos/modules/harness/drivers/codex.py
[dflos-ui] terminal: on
```

The second line names the LLM lane the bridge selected. Confirm that it is the
lane you expect. The third line reports the terminal panel. `off` names the
reason.

## Update

```bash
cd /opt/dflos-ui
sudo -u dflos-ui git pull
sudo -u dflos-ui npm ci
sudo -u dflos-ui npm run build
sudo -u dflos-ui npm ci --omit=dev
sudo systemctl restart dflos-ui
```
