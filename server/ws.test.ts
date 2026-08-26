// @vitest-environment node
import { randomUUID } from 'node:crypto';
import type { WebSocket } from 'ws';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ServerMsg } from '../shared/protocol.js';
import type { Pty } from './terminals.js';

// Only the pty spawn is faked. isValidTermId stays REAL, because the defect
// this file exists for was the validator disagreeing with the client.
vi.mock('./terminals.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./terminals.js')>();
  return { ...actual, open: vi.fn(async () => fakePty()) };
});

const { handle } = await import('./ws.js');
const terminals = await import('./terminals.js');

function fakePty(): Pty {
  return { write: vi.fn(), resize: vi.fn(), kill: vi.fn(), onData: vi.fn(), onExit: vi.fn() };
}

function socket(): { ws: WebSocket; frames: ServerMsg[] } {
  const frames: ServerMsg[] = [];
  const ws = {
    OPEN: 1,
    readyState: 1,
    send: (raw: string) => frames.push(JSON.parse(raw) as ServerMsg),
  } as unknown as WebSocket;
  return { ws, frames };
}

beforeEach(() => {
  vi.mocked(terminals.open).mockImplementation(async () => fakePty());
});

describe('term-open', () => {
  it('opens a terminal for the id the SPA mints', async () => {
    const { ws, frames } = socket();
    const termId = randomUUID();

    await handle(ws, new Map(), { t: 'term-open', termId, cols: 80, rows: 24 });

    expect(frames).toEqual([{ t: 'term-opened', termId }]);
  });

  it('ANSWERS a refused id instead of going quiet', async () => {
    const { ws, frames } = socket();

    await handle(ws, new Map(), { t: 'term-open', termId: 'a'.repeat(65), cols: 80, rows: 24 });

    // The bare `return` here is what made the panel hang: the client cannot
    // tell a refusal from a slow box.
    expect(frames).toHaveLength(1);
    expect(frames[0].t).toBe('term-exit');
  });

  it('echoes the refused id back, so the panel can match the frame', async () => {
    const { ws, frames } = socket();
    const termId = 'has spaces';

    await handle(ws, new Map(), { t: 'term-open', termId, cols: 80, rows: 24 });

    expect(frames[0]).toMatchObject({ t: 'term-exit', termId });
  });

  it('answers a duplicate id with a reason', async () => {
    const { ws, frames } = socket();
    const termId = randomUUID();
    const terms = new Map<string, Pty>([[termId, fakePty()]]);

    await handle(ws, terms, { t: 'term-open', termId, cols: 80, rows: 24 });

    expect(frames).toHaveLength(1);
    expect(frames[0]).toMatchObject({ t: 'term-exit', termId });
  });

  it('still reports a host with no pty', async () => {
    vi.mocked(terminals.open).mockImplementation(async () => null);
    const { ws, frames } = socket();
    const termId = randomUUID();

    await handle(ws, new Map(), { t: 'term-open', termId, cols: 80, rows: 24 });

    expect(frames[0]).toMatchObject({ t: 'term-exit', termId, reason: 'Terminal unavailable on this host.' });
  });
});
