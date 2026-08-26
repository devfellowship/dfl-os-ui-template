import type { Dflos } from '../types/dflos';

/** Inert Dflos value for rendering panels in tests without a live bridge. */
export const DFLOS_STUB: Dflos = {
  connection: 'open',
  harness: { cmd: '/opt/dflos/modules/harness/drivers/codex.py', driver: 'codex', sessionPrefix: 'web-' },
  terminal: { enabled: true, reason: null },
  sessions: [],
  activeId: null,
  messages: [],
  pending: false,
  error: null,
  createSession: () => {},
  openSession: () => {},
  deleteSession: () => {},
  send: () => {},
  sendRaw: () => {},
  onTerminal: () => () => {},
};
