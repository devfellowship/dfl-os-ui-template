import type {
  ClientMsg,
  HarnessInfo,
  Message,
  ServerMsg,
  SessionSummary,
  TerminalInfo,
} from '../../shared/protocol';

export type ConnectionState = 'connecting' | 'open' | 'closed';

export type TerminalStatus = 'idle' | 'opening' | 'open' | 'closed';

export interface Dflos {
  connection: ConnectionState;
  harness: HarnessInfo | null;
  terminal: TerminalInfo | null;
  sessions: SessionSummary[];
  activeId: string | null;
  messages: Message[];
  pending: boolean;
  error: string | null;
  createSession(): void;
  openSession(id: string): void;
  deleteSession(id: string): void;
  send(text: string): void;
  sendRaw(msg: ClientMsg): void;
  onTerminal(handler: (msg: ServerMsg) => void): () => void;
}
