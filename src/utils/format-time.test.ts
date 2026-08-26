import { describe, expect, it } from 'vitest';
import { clockTime, relativeTime } from './format-time';

const NOW = new Date('2026-08-26T15:04:00Z').getTime();

describe('relativeTime', () => {
  it('collapses anything under a minute to "now"', () => {
    expect(relativeTime(NOW - 30_000, NOW)).toBe('now');
  });

  it('steps up through minutes, hours and days', () => {
    expect(relativeTime(NOW - 5 * 60_000, NOW)).toBe('5m');
    expect(relativeTime(NOW - 3 * 3_600_000, NOW)).toBe('3h');
    expect(relativeTime(NOW - 2 * 86_400_000, NOW)).toBe('2d');
  });

  it('never renders a negative age when the clock skews', () => {
    expect(relativeTime(NOW + 60_000, NOW)).toBe('now');
  });
});

describe('clockTime', () => {
  it('zero-pads both fields', () => {
    const at = new Date(2026, 7, 26, 9, 5).getTime();
    expect(clockTime(at)).toBe('09:05');
  });
});
