// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { resolveStatic } from './static-path.js';

const ROOT = '/srv/app/dist';

describe('resolveStatic', () => {
  it('resolves a normal asset', () => {
    expect(resolveStatic(ROOT, '/assets/index.js')).toBe('/srv/app/dist/assets/index.js');
  });

  it('rejects a climb out of the build directory', () => {
    expect(resolveStatic(ROOT, '/../package.json')).toBeNull();
    expect(resolveStatic(ROOT, '/../../../etc/passwd')).toBeNull();
    expect(resolveStatic(ROOT, '/assets/../../.env')).toBeNull();
  });

  it('rejects a sibling directory that merely shares the prefix', () => {
    expect(resolveStatic(ROOT, '/../dist-private/secret.json')).toBeNull();
  });

  it('keeps the root inside, leaving the file-or-directory call to the caller', () => {
    expect(resolveStatic(ROOT, '/')).toBe('/srv/app/dist/');
    expect(resolveStatic(ROOT, '')).toBeNull();
  });
});
