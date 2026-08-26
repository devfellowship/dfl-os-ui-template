import { lazy } from 'react';

// xterm is the heaviest thing in the bundle and the panel is optional on hosts
// without node-pty, so it must not sit on the critical path for the chat.
export const TerminalPanelAsync = lazy(() =>
  import('./terminal-panel').then((mod) => ({ default: mod.TerminalPanel })),
);
