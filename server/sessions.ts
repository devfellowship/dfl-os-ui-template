import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { stateDir } from './config.js';
import type { Message, SessionSummary } from '../shared/protocol.js';

interface StoredSession {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: Message[];
}

const TITLE_MAX = 60;

function dir(): string {
  const d = path.join(stateDir(), 'sessions');
  fs.mkdirSync(d, { recursive: true });
  return d;
}

/**
 * The id lands in a filesystem path and in the harness session key, so it must
 * never be able to escape either. Ids are minted here as UUIDs, but a client
 * can name any id it likes on the wire — reject anything that is not the shape
 * we mint rather than trying to sanitise it.
 */
export function isValidId(id: unknown): id is string {
  return typeof id === 'string' && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id);
}

function file(id: string): string {
  return path.join(dir(), `${id}.json`);
}

function read(id: string): StoredSession | null {
  if (!isValidId(id)) return null;
  try {
    const raw = fs.readFileSync(file(id), 'utf8');
    const parsed = JSON.parse(raw) as StoredSession;
    if (!Array.isArray(parsed.messages)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function write(session: StoredSession): void {
  const target = file(session.id);
  const tmp = `${target}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(session), 'utf8');
  fs.renameSync(tmp, target);
}

function summarize(session: StoredSession): SessionSummary {
  return {
    id: session.id,
    title: session.title,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    messageCount: session.messages.length,
  };
}

export function titleFrom(text: string): string {
  const line = text.trim().split('\n')[0]?.trim() ?? '';
  if (!line) return 'New session';
  return line.length > TITLE_MAX ? `${line.slice(0, TITLE_MAX - 1)}…` : line;
}

export function list(): SessionSummary[] {
  return fs
    .readdirSync(dir())
    .filter((name) => name.endsWith('.json'))
    .map((name) => read(name.slice(0, -'.json'.length)))
    .filter((s): s is StoredSession => s !== null)
    .map(summarize)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export function create(): SessionSummary {
  const now = Date.now();
  const session: StoredSession = { id: randomUUID(), title: 'New session', createdAt: now, updatedAt: now, messages: [] };
  write(session);
  return summarize(session);
}

export function history(id: string): Message[] {
  return read(id)?.messages ?? [];
}

export function exists(id: string): boolean {
  return read(id) !== null;
}

export function append(id: string, message: Message): void {
  const session = read(id);
  if (!session) return;
  session.messages.push(message);
  session.updatedAt = message.at;
  if (session.title === 'New session' && message.role === 'user') {
    session.title = titleFrom(message.text);
  }
  write(session);
}

export function remove(id: string): void {
  if (!isValidId(id)) return;
  try {
    fs.unlinkSync(file(id));
  } catch {
    // Already gone — deleting a session is idempotent by design.
  }
}
