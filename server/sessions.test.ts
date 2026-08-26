// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { Message } from '../shared/protocol.js';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dflos-ui-test-'));
process.env.DFLOS_HOME = root;

const sessions = await import('./sessions.js');

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

function userMessage(text: string): Message {
  return { id: crypto.randomUUID(), role: 'user', text, at: Date.now() };
}

describe('isValidId', () => {
  it('accepts the uuid shape it mints', () => {
    expect(sessions.isValidId(crypto.randomUUID())).toBe(true);
  });

  it('rejects path traversal and other non-uuid input', () => {
    expect(sessions.isValidId('../../../etc/passwd')).toBe(false);
    expect(sessions.isValidId('../../.memory/harness/codex-threads/web-1')).toBe(false);
    expect(sessions.isValidId('')).toBe(false);
    expect(sessions.isValidId(42)).toBe(false);
  });
});

describe('session store', () => {
  it('round-trips a turn and titles the session from the first user message', () => {
    const created = sessions.create();
    expect(created.title).toBe('New session');

    const message = userMessage('Deploy the staging box');
    sessions.append(created.id, message);

    expect(sessions.history(created.id)).toHaveLength(1);
    const summary = sessions.list().find((s) => s.id === created.id);
    expect(summary?.title).toBe('Deploy the staging box');
    expect(summary?.messageCount).toBe(1);
  });

  it('treats an unknown or hostile id as absent rather than reading off-tree', () => {
    expect(sessions.exists('../../../etc/passwd')).toBe(false);
    expect(sessions.exists(crypto.randomUUID())).toBe(false);
    expect(sessions.history('../../../etc/passwd')).toEqual([]);
  });

  it('deletes idempotently and leaves nothing behind', () => {
    const created = sessions.create();
    sessions.remove(created.id);
    sessions.remove(created.id);
    expect(sessions.exists(created.id)).toBe(false);
  });

  it('orders the list by most recently updated', () => {
    const older = sessions.create();
    const newer = sessions.create();
    sessions.append(older.id, { ...userMessage('older'), at: 1_000 });
    sessions.append(newer.id, { ...userMessage('newer'), at: 2_000 });

    const ids = sessions.list().map((s) => s.id);
    expect(ids.indexOf(newer.id)).toBeLessThan(ids.indexOf(older.id));
  });
});

describe('titleFrom', () => {
  it('uses the first non-empty line', () => {
    expect(sessions.titleFrom('  restart nginx\nand tail the log ')).toBe('restart nginx');
  });

  it('falls back when the message is blank', () => {
    expect(sessions.titleFrom('   \n  ')).toBe('New session');
  });

  it('truncates a long line with an ellipsis', () => {
    const title = sessions.titleFrom('x'.repeat(200));
    expect(title).toHaveLength(60);
    expect(title.endsWith('…')).toBe(true);
  });
});
