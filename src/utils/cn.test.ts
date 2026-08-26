import { describe, expect, it } from 'vitest';
import { cn } from './cn';

describe('cn', () => {
  it('joins the truthy parts and drops the rest', () => {
    expect(cn('a', false, undefined, 'b', null)).toBe('a b');
  });

  it('returns an empty string when nothing applies', () => {
    expect(cn(false, undefined)).toBe('');
  });
});
