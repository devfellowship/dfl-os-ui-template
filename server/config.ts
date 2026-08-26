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

export interface ResolvedStateDir {
  dir: string;
  /** True when the preferred directory was unusable and HOME took over. */
  fallback: boolean;
  /** Why the preferred directory was rejected. Null when it was accepted. */
  reason: string | null;
  /** The directory that was tried first, for the warning text. */
  preferred: string;
}

/**
 * Where this bridge keeps its own transcripts. The harness driver keeps its
 * own continuity state (codex thread ids, openrouter turn memory) elsewhere
 * under the same tree and owns it — these files are for rendering the UI only,
 * and deleting them never corrupts a live agent session.
 *
 * The fallback exists so a dev box with no write access to $DFLOS_HOME still
 * runs. On a real install it is almost always a defect: a service user that
 * cannot reach $DFLOS_HOME/.memory writes its transcripts to its own HOME, and
 * the session list looks empty instead of broken. A mode of 0700 on the PARENT
 * is enough to trigger it, even when .memory/ui itself has the right owner. So
 * the caller gets the reason and index.ts prints it at start.
 */
export function resolveStateDir(home: string = DFLOS_HOME): ResolvedStateDir {
  const preferred = path.join(home, '.memory', 'ui');
  try {
    fs.mkdirSync(preferred, { recursive: true });
    fs.accessSync(preferred, fs.constants.W_OK);
    return { dir: preferred, fallback: false, reason: null, preferred };
  } catch (err) {
    const fallback = path.join(os.homedir(), '.dflos-ui');
    fs.mkdirSync(fallback, { recursive: true });
    return {
      dir: fallback,
      fallback: true,
      reason: err instanceof Error ? err.message : String(err),
      preferred,
    };
  }
}

export function stateDir(): string {
  return resolveStateDir().dir;
}

export interface ResolvedHarness {
  cmd: string | null;
  driver: string | null;
}

/** The lanes this bridge can spawn, in the order the probe walks them. */
const LANES = ['openrouter', 'codex'];

export const CONFIG_FILENAME = 'dflos.config.yaml';

/**
 * Maps a configured provider name onto a lane this bridge can spawn.
 *
 * DFLOS spells the subscription lanes `codex-subscription` and
 * `claude-code-subscription`: the suffix selects the AUTH mode, not the driver
 * file, and the driver file is `codex.py`. So the suffix is dropped before the
 * match. A name with no lane here (`claude-code`) returns null and the caller
 * falls back to the filesystem probe.
 */
export function laneFromDriverName(value: string): string | null {
  const lane = value.trim().toLowerCase().replace(/-subscription$/, '');
  return LANES.includes(lane) ? lane : null;
}

/**
 * Reads `llm_provider.driver` out of a dflos.config.yaml body.
 *
 * This is a deliberate 20-line reader and NOT a YAML dependency. The whole
 * point of this template is that a fork installs three runtime packages, and
 * one config key does not justify a parser.
 *
 * Two traps in the real file, both observed on a real DFLOS box (2026-08-26):
 *   1. The `harness:` block ALSO has a `driver:` key, and it comes first. So
 *      the scan must stay inside the `llm_provider:` block.
 *   2. That block documents its alternatives in comments, and those comments
 *      contain the literal text `driver: claude-code-subscription` ABOVE the
 *      real key. So every line is stripped of its comment BEFORE the match.
 */
export function parseConfiguredLane(body: string): string | null {
  let inside = false;
  let depth: number | null = null;

  for (const raw of body.split(/\r?\n/)) {
    const line = raw.split('#')[0].replace(/\s+$/, '');
    if (!line) continue;

    const indent = line.length - line.trimStart().length;
    if (indent === 0) {
      inside = /^llm_provider\s*:/.test(line);
      depth = null;
      continue;
    }
    if (!inside) continue;

    // The first key inside the block fixes the depth of a direct child, so the
    // reader works with 2-space and 4-space files alike. `options:` nests one
    // level deeper and is skipped by the same rule.
    if (depth === null) depth = indent;
    if (indent !== depth) continue;

    const match = /^driver\s*:\s*(.+)$/.exec(line.trimStart());
    if (match) return laneFromDriverName(match[1].replace(/^["']|["']$/g, ''));
  }
  return null;
}

/**
 * The lane the installed DFLOS profile declares, or null when the file is
 * absent, unreadable or names a lane this bridge cannot spawn. A missing config
 * is normal on a dev box, so it must never throw.
 */
export function configuredLane(home: string = DFLOS_HOME): string | null {
  try {
    return parseConfiguredLane(fs.readFileSync(path.join(home, CONFIG_FILENAME), 'utf8'));
  } catch {
    return null;
  }
}

/**
 * Mirrors the resolution the telegram/whatsapp bridges do, with one addition.
 * Precedence, highest first:
 *   1. DFLOS_HARNESS_CMD  — an explicit driver path.
 *   2. DFLOS_LLM_DRIVER   — an explicit lane.
 *   3. llm_provider.driver in $DFLOS_HOME/dflos.config.yaml.
 *   4. The filesystem probe.
 *
 * Step 3 is what a real install needs. The measured box declares
 * `codex-subscription` in the config file and sets DFLOS_LLM_DRIVER nowhere, so
 * the probe alone picked the openrouter lane and answered every turn from the
 * wrong provider.
 */
export function resolveHarness(home: string = DFLOS_HOME): ResolvedHarness {
  const explicit = env('DFLOS_HARNESS_CMD');
  if (explicit) {
    return { cmd: explicit, driver: laneOf(explicit) };
  }

  const preferred = laneFromDriverName(env('DFLOS_LLM_DRIVER')) ?? configuredLane(home);
  const lanes = preferred ? [preferred, ...LANES.filter((l) => l !== preferred)] : LANES;
  const roots = [path.join(home, 'modules', 'harness', 'drivers'), '/opt/dflos/modules/harness/drivers'];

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
