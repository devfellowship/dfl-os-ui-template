import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const LOOPBACK = new Set(['127.0.0.1', '::1', 'localhost']);

function env(name: string, fallback = ''): string {
  return (process.env[name] ?? fallback).trim();
}

export const DFLOS_HOME = env('DFLOS_HOME', '/opt/dflos');

/**
 * Session-key prefix. Every DFLOS channel bridge namespaces its keys by
 * channel (`tg-` for telegram, `wa-` for whatsapp) because the harness driver
 * persists per-session continuity under that key — sharing a key across
 * channels would splice two unrelated conversations into one codex thread.
 */
export const SESSION_PREFIX = 'web-';

/**
 * Outer bound on ONE harness turn, deliberately a different variable from the
 * driver's own DFLOS_HARNESS_TIMEOUT and deliberately larger than it. The two
 * used to share a name with mismatched defaults on the whatsapp bridge, so the
 * outer wrapper killed still-productive turns before the driver's own timeout,
 * retry and error-classification could run (AMB, 2026-08-20).
 */
export const HARNESS_WAIT_TIMEOUT_MS = Number(env('DFLOS_UI_HARNESS_WAIT_TIMEOUT', '420')) * 1000;

export const PORT = Number(env('DFLOS_UI_PORT', '7801'));
export const HOST = env('DFLOS_UI_HOST', '127.0.0.1');
export const ALLOW_REMOTE = env('DFLOS_UI_ALLOW_REMOTE') === '1';
export const TERMINAL_ENABLED = env('DFLOS_UI_TERMINAL', '1') !== '0';
export const SHELL = env('SHELL', '/bin/bash');

export function isLoopback(host: string): boolean {
  return LOOPBACK.has(host);
}

/**
 * Where this bridge keeps its own transcripts. The harness driver keeps its
 * own continuity state (codex thread ids, openrouter turn memory) elsewhere
 * under the same tree and owns it — these files are for rendering the UI only,
 * and deleting them never corrupts a live agent session.
 */
export function stateDir(): string {
  const preferred = path.join(DFLOS_HOME, '.memory', 'ui');
  try {
    fs.mkdirSync(preferred, { recursive: true });
    fs.accessSync(preferred, fs.constants.W_OK);
    return preferred;
  } catch {
    const fallback = path.join(os.homedir(), '.dflos-ui');
    fs.mkdirSync(fallback, { recursive: true });
    return fallback;
  }
}

export interface ResolvedHarness {
  cmd: string | null;
  driver: string | null;
}

/**
 * Mirrors the resolution the telegram/whatsapp bridges do: an explicit
 * DFLOS_HARNESS_CMD wins, otherwise probe the installed layout. Lane order
 * follows DFLOS_LLM_DRIVER when set so a box configured for codex is never
 * silently answered by the openrouter lane.
 */
export function resolveHarness(): ResolvedHarness {
  const explicit = env('DFLOS_HARNESS_CMD');
  if (explicit) {
    return { cmd: explicit, driver: laneOf(explicit) };
  }

  const lane = env('DFLOS_LLM_DRIVER');
  const lanes = lane.includes('codex') ? ['codex', 'openrouter'] : ['openrouter', 'codex'];
  const roots = [path.join(DFLOS_HOME, 'modules', 'harness', 'drivers'), '/opt/dflos/modules/harness/drivers'];

  for (const driver of lanes) {
    for (const root of roots) {
      const candidate = path.join(root, `${driver}.py`);
      if (fs.existsSync(candidate)) return { cmd: candidate, driver };
    }
  }
  return { cmd: null, driver: null };
}

function laneOf(cmd: string): string {
  return path.basename(cmd).replace(/\.py$/, '');
}
