// @vitest-environment node
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'check-install.mjs');

interface Check {
  name: string;
  state: 'pass' | 'warn' | 'fail';
  detail: string;
  fix: string | null;
}

function run(): { ok: boolean; checks: Check[]; status: number } {
  let status = 0;
  let stdout = '';
  try {
    stdout = execFileSync(process.execPath, [SCRIPT, '--json'], { encoding: 'utf8' });
  } catch (err) {
    const failure = err as { status?: number; stdout?: string };
    status = failure.status ?? 1;
    stdout = failure.stdout ?? '';
  }
  return { ...(JSON.parse(stdout) as { ok: boolean; checks: Check[] }), status };
}

describe('check-install', () => {
  it('names every prerequisite this bridge depends on', () => {
    const names = run().checks.map((c) => c.name);
    expect(names).toEqual(['node', 'python3', 'node-pty', 'tmux', 'esbuild']);
  });

  it('gives a fix for every check that is not a pass', () => {
    for (const check of run().checks) {
      if (check.state !== 'pass') expect(check.fix).toBeTruthy();
    }
  });

  it('ties the exit code to the FAIL checks only, so a missing tmux never blocks an install', () => {
    const result = run();
    const failed = result.checks.filter((c) => c.state === 'fail');
    expect(result.ok).toBe(failed.length === 0);
    expect(result.status).toBe(failed.length === 0 ? 0 : 1);
  });

  it('passes on the environment that runs this test suite', () => {
    // CI installs the full tree, so node, python3, node-pty and esbuild must
    // all load here. A failure here is the npm allow-scripts regression that
    // this script exists to catch.
    const result = run();
    expect(result.checks.filter((c) => c.state === 'fail')).toEqual([]);
  });
});
