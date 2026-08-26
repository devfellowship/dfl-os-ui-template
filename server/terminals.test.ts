// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { isValidTermId } from './terminals.js';

describe('isValidTermId', () => {
  it('accepts the id the SPA actually mints', () => {
    // THE regression. use-terminal.ts mints crypto.randomUUID(), which is 36
    // characters. The bound was 32, so every real client was refused and the
    // panel hung on `opening` forever. A test over hand-written ids is how
    // that survived, so this case uses the real generator.
    for (let i = 0; i < 20; i += 1) expect(isValidTermId(randomUUID())).toBe(true);
  });

  it('accepts a short id, so a fork can mint its own shape', () => {
    expect(isValidTermId('t1')).toBe(true);
    expect(isValidTermId('a'.repeat(64))).toBe(true);
  });

  it('rejects an id longer than the bound', () => {
    expect(isValidTermId('a'.repeat(65))).toBe(false);
  });

  it('rejects the characters tmux gives a meaning to inside a target', () => {
    expect(isValidTermId('sess:0.1')).toBe(false);
    expect(isValidTermId('a.b')).toBe(false);
    expect(isValidTermId('../etc')).toBe(false);
    expect(isValidTermId('a b')).toBe(false);
  });

  it('rejects an empty id and a value that is not a string', () => {
    expect(isValidTermId('')).toBe(false);
    expect(isValidTermId(undefined)).toBe(false);
    expect(isValidTermId(42)).toBe(false);
  });
});
