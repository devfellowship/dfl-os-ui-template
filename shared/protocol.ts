export const PROTOCOL_VERSION = 1;

export type Role = 'user' | 'assistant';

export interface Message {
  id: string;
  role: Role;
  text: string;
  at: number;
  /** Set on assistant messages the harness reported as a handled failure. */
  error?: boolean;
}

export interface SessionSummary {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messageCount: number;
}

export interface HarnessInfo {
  /** Absolute path of the resolved DFLOS harness driver, or null when missing. */
  cmd: string | null;
  /** Driver lane name derived from the resolved path, e.g. "codex". */
  driver: string | null;
  /** Session-key prefix this bridge uses, mirroring tg-/wa- on other channels. */
  sessionPrefix: string;
}

export interface TerminalInfo {
  enabled: boolean;
  /** Why the terminal is unavailable, when it is. */
  reason: string | null;
}

export type ClientMsg =
  | { t: 'hello' }
  | { t: 'ping' }
  | { t: 'session-create' }
  | { t: 'session-open'; sessionId: string }
  | { t: 'session-delete'; sessionId: string }
  | { t: 'send'; sessionId: string; text: string }
  | { t: 'term-open'; termId: string; cols: number; rows: number }
  | { t: 'term-input'; termId: string; data: string }
  | { t: 'term-resize'; termId: string; cols: number; rows: number }
  | { t: 'term-close'; termId: string };

export type ServerMsg =
  | {
      t: 'ready';
      protocol: number;
      harness: HarnessInfo;
      terminal: TerminalInfo;
      sessions: SessionSummary[];
    }
  | { t: 'pong' }
  | { t: 'sessions'; sessions: SessionSummary[] }
  | { t: 'session-history'; sessionId: string; messages: Message[] }
  | { t: 'turn-start'; sessionId: string; message: Message }
  /**
   * Reserved. The DFLOS harness contract (drivers/harness.md) is one blocking
   * subprocess turn that prints the whole reply at the end, so nothing emits
   * this today. It exists so a future streaming driver is an additive change
   * on the server rather than a protocol break for every consumer of this
   * template.
   */
  | { t: 'turn-delta'; sessionId: string; messageId: string; text: string }
  | { t: 'turn-end'; sessionId: string; message: Message }
  | { t: 'term-opened'; termId: string }
  | { t: 'term-data'; termId: string; data: string }
  | { t: 'term-exit'; termId: string; reason: string }
  | { t: 'error'; message: string };

export function isClientMsg(value: unknown): value is ClientMsg {
  return typeof value === 'object' && value !== null && typeof (value as { t?: unknown }).t === 'string';
}
