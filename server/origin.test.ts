// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isAllowedHost, isAllowedOrigin } from './origin.js';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('isAllowedOrigin', () => {
  it('allows a request with no Origin, since only browsers send one', () => {
    expect(isAllowedOrigin(undefined)).toBe(true);
  });

  it('allows loopback pages', () => {
    expect(isAllowedOrigin('http://localhost:5173')).toBe(true);
    expect(isAllowedOrigin('http://127.0.0.1:7801')).toBe(true);
  });

  it('rejects a drive-by page trying to reach the bridge', () => {
    expect(isAllowedOrigin('https://evil.example')).toBe(false);
  });

  it('is not fooled by a hostname that merely contains a loopback literal', () => {
    expect(isAllowedOrigin('https://127.0.0.1.evil.example')).toBe(false);
    expect(isAllowedOrigin('https://localhost.evil.example')).toBe(false);
  });

  it('rejects a malformed Origin instead of throwing', () => {
    expect(isAllowedOrigin('not a url')).toBe(false);
  });

  it('honours an explicit allowlist entry', () => {
    vi.stubEnv('DFLOS_UI_ALLOWED_ORIGINS', 'https://dflos.example.com, https://other.example');
    expect(isAllowedOrigin('https://dflos.example.com')).toBe(true);
    expect(isAllowedOrigin('https://other.example')).toBe(true);
    expect(isAllowedOrigin('https://third.example')).toBe(false);
  });
});

describe('isAllowedHost', () => {
  it('rejects a missing Host', () => {
    expect(isAllowedHost(undefined)).toBe(false);
  });

  it('always accepts loopback, with or without a port', () => {
    expect(isAllowedHost('127.0.0.1:7801')).toBe(true);
    expect(isAllowedHost('localhost')).toBe(true);
    expect(isAllowedHost('[::1]:7801')).toBe(true);
    expect(isAllowedHost('::1')).toBe(true);
  });

  it('blocks a rebound DNS name pointing at loopback', () => {
    expect(isAllowedHost('rebind.evil.example:7801')).toBe(false);
  });

  it('accepts a host named in the allowlist', () => {
    vi.stubEnv('DFLOS_UI_ALLOWED_HOSTS', 'dflos.example.com, ui.example.org');
    expect(isAllowedHost('dflos.example.com')).toBe(true);
    expect(isAllowedHost('ui.example.org')).toBe(true);
  });

  it('rejects a host the operator did not name', () => {
    vi.stubEnv('DFLOS_UI_ALLOWED_HOSTS', 'dflos.example.com');
    expect(isAllowedHost('other.example.com')).toBe(false);
    expect(isAllowedHost('dflos.example.com.evil.example')).toBe(false);
  });

  it('accepts any port for an allowlist entry that names no port', () => {
    vi.stubEnv('DFLOS_UI_ALLOWED_HOSTS', 'dflos.example.com');
    expect(isAllowedHost('dflos.example.com:443')).toBe(true);
    expect(isAllowedHost('dflos.example.com:7801')).toBe(true);
  });

  it('pins the port when the allowlist entry names one', () => {
    vi.stubEnv('DFLOS_UI_ALLOWED_HOSTS', 'dflos.example.com:443');
    expect(isAllowedHost('dflos.example.com:443')).toBe(true);
    expect(isAllowedHost('dflos.example.com:7801')).toBe(false);
    expect(isAllowedHost('dflos.example.com')).toBe(false);
  });

  it('compares the hostname case-insensitively, as HTTP does', () => {
    vi.stubEnv('DFLOS_UI_ALLOWED_HOSTS', 'DFLOS.Example.COM');
    expect(isAllowedHost('dflos.example.com')).toBe(true);
  });

  // BREAKING CHANGE, 0.1.0 -> next. ALLOW_REMOTE used to return true for every
  // Host. That disabled the DNS-rebinding guard for the whole server the moment
  // an operator opted into a non-loopback bind, so the two concerns are now
  // separate: ALLOW_REMOTE governs the bind, DFLOS_UI_ALLOWED_HOSTS governs the
  // Host. Migration is one line: DFLOS_UI_ALLOWED_HOSTS=<your public host>.
  it('does NOT grant a public host just because remote binding is allowed', () => {
    vi.stubEnv('DFLOS_UI_ALLOW_REMOTE', '1');
    expect(isAllowedHost('dflos.example.com')).toBe(false);
    expect(isAllowedHost('127.0.0.1:7801')).toBe(true);
  });

  it('keeps the two switches independent', () => {
    vi.stubEnv('DFLOS_UI_ALLOW_REMOTE', '0');
    vi.stubEnv('DFLOS_UI_ALLOWED_HOSTS', 'dflos.example.com');
    expect(isAllowedHost('dflos.example.com')).toBe(true);
  });
});
