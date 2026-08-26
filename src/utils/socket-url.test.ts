import { describe, expect, it } from 'vitest';
import { socketUrl } from './socket-url';

describe('socketUrl', () => {
  it('uses ws over plain http', () => {
    expect(socketUrl({ protocol: 'http:', host: '127.0.0.1:5173' })).toBe('ws://127.0.0.1:5173/ws');
  });

  it('upgrades to wss when the page is served over https', () => {
    expect(socketUrl({ protocol: 'https:', host: 'box.internal' })).toBe('wss://box.internal/ws');
  });
});
