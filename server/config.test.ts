// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONFIG_FILENAME, configuredLane, laneFromDriverName, parseConfiguredLane, resolveHarness } from './config.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = fs.readFileSync(path.join(HERE, 'fixtures', CONFIG_FILENAME), 'utf8');

const temps: string[] = [];

function box(files: Record<string, string>): string {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'dflos-home-'));
  temps.push(home);
  for (const [rel, body] of Object.entries(files)) {
    const target = path.join(home, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, body);
  }
  return home;
}

const DRIVERS = 'modules/harness/drivers';

afterEach(() => {
  vi.unstubAllEnvs();
  for (const dir of temps.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('laneFromDriverName', () => {
  it('keeps a plain lane name', () => {
    expect(laneFromDriverName('codex')).toBe('codex');
    expect(laneFromDriverName('openrouter')).toBe('openrouter');
  });

  it('drops the -subscription suffix, which selects auth and not the driver file', () => {
    expect(laneFromDriverName('codex-subscription')).toBe('codex');
  });

  it('returns null for a lane this bridge cannot spawn', () => {
    expect(laneFromDriverName('claude-code')).toBeNull();
    expect(laneFromDriverName('claude-code-subscription')).toBeNull();
    expect(laneFromDriverName('')).toBeNull();
  });
});

describe('parseConfiguredLane', () => {
  it('reads the real file shape and picks the codex lane', () => {
    expect(parseConfiguredLane(FIXTURE)).toBe('codex');
  });

  it('is not fooled by the driver key of the harness block above it', () => {
    // `harness.driver` is `claude-code` and it appears FIRST in the file.
    expect(parseConfiguredLane(FIXTURE)).not.toBe('claude-code');
  });

  it('ignores a driver name that only appears inside a comment', () => {
    const body = [
      'llm_provider:',
      '  # WIRED — set driver: claude-code-subscription + auth_mode: subscription.',
      '  driver: openrouter',
    ].join('\n');
    expect(parseConfiguredLane(body)).toBe('openrouter');
  });

  it('ignores a commented-out driver line below the real one', () => {
    const body = ['llm_provider:', '  driver: codex-subscription', '  #     driver: openrouter'].join('\n');
    expect(parseConfiguredLane(body)).toBe('codex');
  });

  it('stays inside the block and never reads a sibling top-level key', () => {
    const body = ['llm_provider:', '  enabled: true', 'other_module:', '  driver: openrouter'].join('\n');
    expect(parseConfiguredLane(body)).toBeNull();
  });

  it('skips a deeper key, so options never shadows the block driver', () => {
    const body = ['llm_provider:', '  options:', '    driver: openrouter', '  driver: codex-subscription'].join('\n');
    expect(parseConfiguredLane(body)).toBe('codex');
  });

  it('reads a 4-space file too', () => {
    expect(parseConfiguredLane(['llm_provider:', '    driver: codex'].join('\n'))).toBe('codex');
  });

  it('strips quotes around the value', () => {
    expect(parseConfiguredLane(['llm_provider:', '  driver: "codex-subscription"'].join('\n'))).toBe('codex');
  });

  it('returns null for a body with no llm_provider block', () => {
    expect(parseConfiguredLane('version: 1\nharness:\n  driver: claude-code\n')).toBeNull();
  });
});

describe('configuredLane', () => {
  it('reads the file from the DFLOS home it is given', () => {
    expect(configuredLane(box({ [CONFIG_FILENAME]: FIXTURE }))).toBe('codex');
  });

  it('returns null when the file is absent, instead of throwing', () => {
    expect(configuredLane(box({}))).toBeNull();
  });

  it('returns null when the path is a directory, instead of throwing', () => {
    expect(configuredLane(box({ [`${CONFIG_FILENAME}/keep`]: 'x' }))).toBeNull();
  });
});

describe('resolveHarness', () => {
  it('lets an explicit command win over everything else', () => {
    const home = box({ [CONFIG_FILENAME]: FIXTURE, [`${DRIVERS}/codex.py`]: '', [`${DRIVERS}/openrouter.py`]: '' });
    vi.stubEnv('DFLOS_HARNESS_CMD', '/custom/openrouter.py');
    expect(resolveHarness(home)).toEqual({ cmd: '/custom/openrouter.py', driver: 'openrouter' });
  });

  it('lets the env var win over the config file', () => {
    const home = box({ [CONFIG_FILENAME]: FIXTURE, [`${DRIVERS}/codex.py`]: '', [`${DRIVERS}/openrouter.py`]: '' });
    vi.stubEnv('DFLOS_LLM_DRIVER', 'openrouter');
    expect(resolveHarness(home).driver).toBe('openrouter');
  });

  it('reads the lane from the config file when the env var is unset', () => {
    // This is the amb-hq case: DFLOS_LLM_DRIVER is set nowhere on that box, and
    // the probe alone answered every turn from the openrouter lane.
    const home = box({ [CONFIG_FILENAME]: FIXTURE, [`${DRIVERS}/codex.py`]: '', [`${DRIVERS}/openrouter.py`]: '' });
    expect(resolveHarness(home).driver).toBe('codex');
  });

  it('falls back to the probe when the config names a lane it cannot spawn', () => {
    const home = box({
      [CONFIG_FILENAME]: 'llm_provider:\n  driver: claude-code-subscription\n',
      [`${DRIVERS}/codex.py`]: '',
      [`${DRIVERS}/openrouter.py`]: '',
    });
    expect(resolveHarness(home).driver).toBe('openrouter');
  });

  it('still finds the only installed driver when the preferred lane is missing', () => {
    const home = box({ [CONFIG_FILENAME]: FIXTURE, [`${DRIVERS}/openrouter.py`]: '' });
    expect(resolveHarness(home).driver).toBe('openrouter');
  });
});
