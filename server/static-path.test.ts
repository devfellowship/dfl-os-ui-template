// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { SERVER_OUT_DIR, resolveDistRoot, resolveStatic } from './static-path.js';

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

describe('resolveDistRoot', () => {
  it('finds the build directory from a source checkout', () => {
    expect(resolveDistRoot('/srv/app/server')).toBe('/srv/app/dist');
  });

  it('finds the SAME build directory from the compiled tree', () => {
    // `npm start` runs dist-server/server/index.js, one level deeper than the
    // source entrypoint. A fixed '..' resolved to /srv/app/dist-server/dist and
    // every request answered "Build the SPA first".
    expect(resolveDistRoot(`/srv/app/${SERVER_OUT_DIR}/server`)).toBe('/srv/app/dist');
  });

  it('names the output directory the build actually writes', () => {
    expect(SERVER_OUT_DIR).toBe('dist-server');
  });

  it('does not hop twice for a directory that merely resembles the output one', () => {
    expect(resolveDistRoot('/srv/dist-server-old/server')).toBe('/srv/dist-server-old/dist');
  });

  it('honours an explicit output directory name', () => {
    expect(resolveDistRoot('/srv/app/build/server', 'build')).toBe('/srv/app/dist');
  });
});
