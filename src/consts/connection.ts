import type { ConnectionState } from '../types/dflos';

export const PING_INTERVAL_MS = 15_000;
export const RECONNECT_DELAY_MS = 1_500;

export const CONNECTION_LABEL: Record<ConnectionState, string> = {
  connecting: 'connecting',
  open: 'online',
  closed: 'offline',
};

export const CONNECTION_DOT: Record<ConnectionState, string> = {
  connecting: 'bg-accent animate-pulse',
  open: 'bg-ok',
  closed: 'bg-danger',
};
