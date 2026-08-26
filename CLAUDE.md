# dfl-os-ui-template

Minimal web UI for a DFLOS box: sessions, chat, terminal. No auth, no telemetry.
Read `README.md` for the architecture before changing anything under `server/`.

## The one thing to understand first

This is a **channel bridge**, not a client of some DFLOS API — there is no such
API. The harness contract is a blocking CLI turn that prints the whole reply to
stdout (`dfl-os-installer/drivers/harness.md`). Anything that assumes an HTTP
endpoint, a streaming socket or a long-lived agent process is wrong.

## Rules

- `shared/protocol.ts` is the single source of truth for the wire format. Both
  sides import it; never redeclare a message shape locally.
- Adding a `ServerMsg` variant is additive. Changing or removing one is a break
  for every fork of this template — bump `PROTOCOL_VERSION` if you must.
- The outer turn timeout must stay **above** the driver's own
  `DFLOS_HARNESS_TIMEOUT`, or the wrapper kills productive turns before the
  driver can classify its own failure.
- Session keys stay prefixed `web-`. Never reuse a key across channels.
- `npm start` runs compiled JavaScript, never `tsx`. `tsx` is a devDependency
  and a production box installs with `npm ci --omit=dev`.
- The lane resolution reads `llm_provider.driver` from `dflos.config.yaml`. Keep
  it dependency-free: strip comments, stay inside the block, and fall through to
  the probe on anything unknown. Never add a YAML parser for one key.
- Keep the terminal optional: node-pty is an optional native dependency and a
  missing build must degrade to a disabled panel, never crash the chat bridge.
- **Never refuse a client frame with a bare `return`.** Answer with the frame
  the client already renders (`term-exit`, `error`). A refusal the UI cannot
  see is the same thing as a hang, and it is what made the terminal panel
  unopenable for every client (2026-08-26). The three `term-input`-class
  no-ops are the one documented exception, and the comment there says why.
- **A validator must accept what the other side actually sends.** Test it with
  the real generator, and not with a hand-written id. `isValidTermId` passed
  every hand-written case and rejected every `crypto.randomUUID()`.
- **A degradation must be visible.** This bridge degrades instead of failing in
  several places, and every one of them cost hours on the first real install.
  The start log names the harness lane, the terminal state and the state
  directory. A new fallback gets a line there, and a warning when the fallback
  means a broken install.
- `scripts/check-install.mjs` stays plain ESM with no dependency. An installer
  runs it before the build and after `npm ci --omit=dev`, so it must not need
  `tsx`, a devDependency or a compiled tree.

## Security (non-negotiable)

No auth + a spawned shell means the guards *are* the security model:

- Loopback bind by default; `DFLOS_UI_ALLOW_REMOTE=1` is the only way off it.
  That variable governs the **bind only**. It must never grant a Host again: it
  used to, and one switch answering two questions forced an operator to disable
  the rebinding guard for every name to make one name work.
- WebSocket Origin allowlist and Host pinning. Do not relax either to "make it
  work" behind a proxy — add the proxy's origin to `DFLOS_UI_ALLOWED_ORIGINS`
  and its public name to `DFLOS_UI_ALLOWED_HOSTS`.
- Validate every client-supplied id against the shape the server mints. Ids
  reach the filesystem and the harness session key.
- All configuration is server-side. Never introduce a `VITE_`-prefixed variable
  for anything sensitive: it is public in the bundle.

## Conventions

- Atomic design under `src/components/{atoms,molecules,organisms,pages}`.
- kebab-case filenames, PascalCase components, one component per file, ≤150 lines.
- Logic in `src/hooks/use-*.ts`; pure functions in `src/utils/*.ts` with a
  `.test.ts` alongside; static values in `src/consts/`; domain types in
  `src/types/`.
- English everywhere. No comments except a non-obvious *why*.
- `npm run verify` must be green before a PR.
