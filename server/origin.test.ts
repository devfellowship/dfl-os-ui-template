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

  it('accepts loopback with or without a port', () => {
    expect(isAllowedHost('127.0.0.1:7801')).toBe(true);
    expect(isAllowedHost('localhost')).toBe(true);
  });

  it('blocks a rebound DNS name pointing at loopback', () => {
    expect(isAllowedHost('rebind.evil.example:7801')).toBe(false);
  });

  it('stands down once the operator opts into remote binding', () => {
    vi.stubEnv('DFLOS_UI_ALLOW_REMOTE', '1');
    expect(isAllowedHost('dflos.example.com')).toBe(true);
  });
});
