import fs from 'node:fs';
import { SHELL, TERMINAL_ENABLED } from './config.js';

export interface Pty {
  write(data: string): void;
  resize(cols: number, rows: number): void;
  kill(): void;
  onData(cb: (data: string) => void): void;
  onExit(cb: () => void): void;
}

interface PtyModule {
  spawn(
    file: string,
    args: string[],
    opts: { name: string; cols: number; rows: number; cwd: string; env: NodeJS.ProcessEnv },
  ): {
    onData(cb: (data: string) => void): void;
    onExit(cb: () => void): void;
    write(data: string): void;
    resize(cols: number, rows: number): void;
    kill(): void;
  };
}

let ptyModule: PtyModule | null = null;
let ptyLoadError: string | null = null;

/**
 * node-pty is an optional dependency because it needs a native build, and a
 * minimal DFLOS box may not have a toolchain. A missing terminal must degrade
 * to a disabled panel, never take the chat bridge down with it.
 */
async function loadPty(): Promise<PtyModule | null> {
  if (ptyModule || ptyLoadError) return ptyModule;
  try {
    ptyModule = (await import('node-pty')) as unknown as PtyModule;
  } catch (err) {
    ptyLoadError = err instanceof Error ? err.message : String(err);
  }
  return ptyModule;
}

/**
 * A terminal id is client-minted, so it must be bounded here.
 *
 * The bound is DELIBERATELY looser than the session-id validator in
 * sessions.ts. A session id becomes a filesystem path, so it is pinned to the
 * exact UUID shape the server mints. A terminal id never reaches the
 * filesystem: it becomes a Map key and the tail of a tmux session name
 * (`dflos-ui-<id>`).
 *
 * The two rules:
 *   * 64 characters. The SPA mints `crypto.randomUUID()`, which is 36. A bound
 *     of 32 rejected every real client and the panel hung forever (2026-08-26).
 *     The extra room lets a fork prefix the id without another silent break.
 *   * `[A-Za-z0-9_-]` only. tmux gives `.` and `:` a meaning inside a target
 *     (`session:window.pane`), and `/` would make the id look like a path.
 */
export function isValidTermId(id: unknown): id is string {
  return typeof id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(id);
}

function hasTmux(): boolean {
  return (process.env.PATH ?? '')
    .split(':')
    .filter(Boolean)
    .some((p) => fs.existsSync(`${p}/tmux`));
}

export async function terminalStatus(): Promise<{ enabled: boolean; reason: string | null }> {
  if (!TERMINAL_ENABLED) return { enabled: false, reason: 'disabled by DFLOS_UI_TERMINAL=0' };
  const mod = await loadPty();
  if (!mod) return { enabled: false, reason: `node-pty unavailable: ${ptyLoadError}` };
  return { enabled: true, reason: null };
}

export async function open(termId: string, cols: number, rows: number): Promise<Pty | null> {
  const mod = TERMINAL_ENABLED ? await loadPty() : null;
  if (!mod) return null;

  // `new-session -A` attaches to an existing session of that name or creates
  // it, so a browser reload reattaches to the same shell instead of losing it.
  const [file, args] = hasTmux()
    ? ['tmux', ['new-session', '-A', '-s', `dflos-ui-${termId}`]]
    : [SHELL, []];

  const proc = mod.spawn(file, args, {
    name: 'xterm-256color',
    cols: clamp(cols),
    rows: clamp(rows),
    cwd: process.env.HOME ?? '/',
    env: process.env,
  });

  return {
    write: (data) => proc.write(data),
    resize: (c, r) => proc.resize(clamp(c), clamp(r)),
    kill: () => proc.kill(),
    onData: (cb) => proc.onData(cb),
    onExit: (cb) => proc.onExit(cb),
  };
}

function clamp(value: number): number {
  if (!Number.isFinite(value)) return 80;
  return Math.min(500, Math.max(2, Math.floor(value)));
}
