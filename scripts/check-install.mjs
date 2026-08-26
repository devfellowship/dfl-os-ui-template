#!/usr/bin/env node
// Post-install assertion for a real DFLOS box. Plain ESM, zero dependencies,
// so it runs before the build and after `npm ci --omit=dev`.
//
// WHY this file exists. npm 11.17 defers the install script of a dependency
// behind `allow-scripts`, so `npm ci` prints a warning for esbuild and for
// node-pty and then exits 0. Both packages still work today, because node-pty
// ships a prebuilt binding and the esbuild binary arrives inside a platform
// package. That is luck, not design. A later npm, or a release with no
// prebuild for your platform, breaks the terminal panel on a box that had a
// working one — and the start log reports the same `terminal: off` that a
// deliberate DFLOS_UI_TERMINAL=0 reports. So assert it instead.
//
//   npm run doctor          human-readable report, exit 1 on any FAIL
//   npm run doctor -- --json  the same report as one JSON object
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** A check reports one of three states. Only `fail` sets the exit code. */
const PASS = 'pass';
const WARN = 'warn';
const FAIL = 'fail';

function onPath(binary) {
  return (process.env.PATH ?? '')
    .split(path.delimiter)
    .filter(Boolean)
    .some((dir) => existsSync(path.join(dir, binary)));
}

function nodeCheck() {
  const required = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8')).engines?.node ?? '';
  const floor = (required.match(/(\d+)\.(\d+)/) ?? []).slice(1).map(Number);
  const actual = process.versions.node.split('.').map(Number);
  const ok =
    floor.length !== 2 ||
    actual[0] > floor[0] ||
    (actual[0] === floor[0] && actual[1] >= floor[1]);
  return {
    name: 'node',
    state: ok ? PASS : FAIL,
    detail: `v${process.versions.node}, package.json wants ${required || 'any'}`,
    fix: ok ? null : 'Install a newer Node. The build and the bridge both need it.',
  };
}

function python3Check() {
  const ok = onPath('python3');
  return {
    name: 'python3',
    state: ok ? PASS : FAIL,
    detail: ok ? 'on PATH' : 'not on PATH',
    fix: ok ? null : 'Install python3. The harness driver is a Python CLI, so every chat turn needs it.',
  };
}

async function nodePtyCheck() {
  const installed = existsSync(path.join(ROOT, 'node_modules', 'node-pty', 'package.json'));
  if (!installed) {
    return {
      name: 'node-pty',
      state: WARN,
      detail: 'not installed (optional dependency, skipped)',
      fix: 'Install `build-essential`, then run `npm ci` again, to get the terminal panel.',
    };
  }
  try {
    await import('node-pty');
    return { name: 'node-pty', state: PASS, detail: 'loads, so the terminal panel works', fix: null };
  } catch (err) {
    return {
      name: 'node-pty',
      state: FAIL,
      detail: `installed but it does not load: ${err instanceof Error ? err.message : String(err)}`,
      fix: 'The native binding is missing. Install `build-essential`, then run `npm rebuild node-pty`.',
    };
  }
}

function tmuxCheck() {
  const ok = onPath('tmux');
  return {
    name: 'tmux',
    state: ok ? PASS : WARN,
    detail: ok ? 'on PATH' : 'not on PATH',
    fix: ok ? null : 'Install tmux. Without it a browser reload loses the shell and the work inside it.',
  };
}

async function esbuildCheck() {
  // esbuild is a devDependency, through vite. `npm ci --omit=dev` removes it,
  // and that is the normal state of a production box after the build.
  if (!existsSync(path.join(ROOT, 'node_modules', 'esbuild', 'package.json'))) {
    return { name: 'esbuild', state: PASS, detail: 'absent (expected after npm ci --omit=dev)', fix: null };
  }
  try {
    const esbuild = await import('esbuild');
    await esbuild.transform('const a = 1;', { loader: 'ts' });
    return { name: 'esbuild', state: PASS, detail: `binary runs (v${esbuild.version})`, fix: null };
  } catch (err) {
    return {
      name: 'esbuild',
      state: FAIL,
      detail: `installed but it does not run: ${err instanceof Error ? err.message : String(err)}`,
      fix: 'Run `node node_modules/esbuild/install.js`, or reinstall with the install scripts allowed.',
    };
  }
}

export async function report() {
  return [nodeCheck(), python3Check(), await nodePtyCheck(), tmuxCheck(), await esbuildCheck()];
}

const MARK = { [PASS]: 'ok  ', [WARN]: 'warn', [FAIL]: 'FAIL' };

async function main() {
  const checks = await report();
  const failed = checks.filter((c) => c.state === FAIL);

  if (process.argv.includes('--json')) {
    console.log(JSON.stringify({ ok: failed.length === 0, checks }, null, 2));
  } else {
    for (const c of checks) {
      console.log(`[${MARK[c.state]}] ${c.name.padEnd(10)} ${c.detail}`);
      if (c.fix) console.log(`            → ${c.fix}`);
    }
    console.log(failed.length === 0 ? '\nInstall check passed.' : `\nInstall check failed: ${failed.length}.`);
  }
  process.exitCode = failed.length === 0 ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
