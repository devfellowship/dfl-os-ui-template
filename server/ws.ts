import { randomUUID } from 'node:crypto';
import type { WebSocket, WebSocketServer } from 'ws';
import { PROTOCOL_VERSION, isClientMsg } from '../shared/protocol.js';
import type { ClientMsg, Message, ServerMsg } from '../shared/protocol.js';
import { SESSION_PREFIX, resolveHarness } from './config.js';
import { runTurn } from './harness.js';
import * as sessions from './sessions.js';
import { isValidTermId, open as openPty, terminalStatus } from './terminals.js';
import type { Pty } from './terminals.js';

export const MAX_FRAME_BYTES = 1_000_000;

const clients = new Set<WebSocket>();
const busy = new Set<string>();

function send(ws: WebSocket, msg: ServerMsg): void {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
}

function broadcast(msg: ServerMsg): void {
  const payload = JSON.stringify(msg);
  for (const ws of clients) {
    if (ws.readyState === ws.OPEN) ws.send(payload);
  }
}

export function attach(wss: WebSocketServer): void {
  wss.on('connection', (ws: WebSocket) => {
    clients.add(ws);
    const terms = new Map<string, Pty>();

    ws.on('message', (raw: Buffer) => {
      if (raw.length > MAX_FRAME_BYTES) {
        send(ws, { t: 'error', message: 'Frame too large.' });
        return;
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw.toString('utf8'));
      } catch {
        send(ws, { t: 'error', message: 'Malformed frame.' });
        return;
      }
      if (!isClientMsg(parsed)) {
        send(ws, { t: 'error', message: 'Malformed frame.' });
        return;
      }
      void handle(ws, terms, parsed);
    });

    ws.on('close', () => {
      clients.delete(ws);
      // tmux keeps the underlying shell alive, so killing the client process
      // detaches this browser without destroying the session it was attached to.
      for (const pty of terms.values()) pty.kill();
      terms.clear();
    });
  });
}

/** Exported for the wire tests: a silent branch here is invisible to the UI. */
export async function handle(ws: WebSocket, terms: Map<string, Pty>, msg: ClientMsg): Promise<void> {
  switch (msg.t) {
    case 'hello': {
      const { cmd, driver } = resolveHarness();
      send(ws, {
        t: 'ready',
        protocol: PROTOCOL_VERSION,
        harness: { cmd, driver, sessionPrefix: SESSION_PREFIX },
        terminal: await terminalStatus(),
        sessions: sessions.list(),
      });
      return;
    }

    case 'ping':
      send(ws, { t: 'pong' });
      return;

    case 'session-create':
      sessions.create();
      broadcast({ t: 'sessions', sessions: sessions.list() });
      return;

    case 'session-open': {
      if (!sessions.exists(msg.sessionId)) {
        send(ws, { t: 'error', message: 'Unknown session.' });
        return;
      }
      send(ws, { t: 'session-history', sessionId: msg.sessionId, messages: sessions.history(msg.sessionId) });
      return;
    }

    case 'session-delete':
      sessions.remove(msg.sessionId);
      broadcast({ t: 'sessions', sessions: sessions.list() });
      return;

    case 'send':
      await turn(ws, msg.sessionId, msg.text);
      return;

    case 'term-open': {
      // A refusal the client cannot see is the same thing as a hang. Both
      // rejections below used to be a bare `return`, so the panel waited for a
      // frame that never came, and the server logged nothing (2026-08-26).
      // `term-exit` is the frame the panel already renders, so it is the right
      // channel for a refusal.
      if (!isValidTermId(msg.termId)) {
        const id = String(msg.termId);
        console.warn(`[dflos-ui] term-open rejected: bad terminal id (${id.length} chars)`);
        send(ws, { t: 'term-exit', termId: id, reason: 'Rejected terminal id.' });
        return;
      }
      if (terms.has(msg.termId)) {
        send(ws, {
          t: 'term-exit',
          termId: msg.termId,
          reason: 'This terminal id is already open on this connection.',
        });
        return;
      }
      const pty = await openPty(msg.termId, msg.cols, msg.rows);
      if (!pty) {
        send(ws, { t: 'term-exit', termId: msg.termId, reason: 'Terminal unavailable on this host.' });
        return;
      }
      terms.set(msg.termId, pty);
      pty.onData((data) => send(ws, { t: 'term-data', termId: msg.termId, data }));
      pty.onExit(() => {
        terms.delete(msg.termId);
        send(ws, { t: 'term-exit', termId: msg.termId, reason: 'Shell exited.' });
      });
      send(ws, { t: 'term-opened', termId: msg.termId });
      return;
    }

    // These three stay silent on an unknown id, and that is deliberate. The id
    // is unknown only after the terminal already exited, and the client already
    // has the `term-exit` frame that says so. One answer per keystroke would be
    // a storm with no new information in it.
    case 'term-input':
      terms.get(msg.termId)?.write(msg.data);
      return;

    case 'term-resize':
      terms.get(msg.termId)?.resize(msg.cols, msg.rows);
      return;

    case 'term-close': {
      terms.get(msg.termId)?.kill();
      terms.delete(msg.termId);
      return;
    }
  }
}

async function turn(ws: WebSocket, sessionId: string, text: string): Promise<void> {
  const trimmed = typeof text === 'string' ? text.trim() : '';
  if (!trimmed) {
    send(ws, { t: 'error', message: 'Empty message.' });
    return;
  }
  if (!sessions.exists(sessionId)) {
    send(ws, { t: 'error', message: 'Unknown session.' });
    return;
  }
  // The harness driver serialises continuity per session key; two concurrent
  // turns on one key would interleave into the same codex thread.
  if (busy.has(sessionId)) {
    send(ws, { t: 'error', message: 'This session already has a turn in flight.' });
    return;
  }
  busy.add(sessionId);

  const userMessage: Message = { id: randomUUID(), role: 'user', text: trimmed, at: Date.now() };
  sessions.append(sessionId, userMessage);
  broadcast({ t: 'turn-start', sessionId, message: userMessage });
  broadcast({ t: 'sessions', sessions: sessions.list() });

  try {
    const result = await runTurn(sessionId, trimmed);
    const reply: Message = {
      id: randomUUID(),
      role: 'assistant',
      text: result.text,
      at: Date.now(),
      ...(result.error ? { error: true } : {}),
    };
    sessions.append(sessionId, reply);
    broadcast({ t: 'turn-end', sessionId, message: reply });
    broadcast({ t: 'sessions', sessions: sessions.list() });
  } finally {
    busy.delete(sessionId);
  }
}
