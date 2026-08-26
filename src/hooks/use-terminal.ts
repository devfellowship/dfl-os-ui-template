import { FitAddon } from '@xterm/addon-fit';
import { Terminal } from '@xterm/xterm';
import { useEffect, useRef, useState } from 'react';
import type { ServerMsg } from '../../shared/protocol';
import { RESIZE_DEBOUNCE_MS, TERMINAL_FONT_SIZE, TERMINAL_THEME } from '../consts/terminal';
import type { Dflos, TerminalStatus } from '../types/dflos';

export function useTerminal(dflos: Dflos, active: boolean) {
  const { connection, sendRaw, onTerminal } = dflos;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [status, setStatus] = useState<TerminalStatus>('idle');

  useEffect(() => {
    const container = containerRef.current;
    if (!active || connection !== 'open' || !container) return;

    const termId = crypto.randomUUID();
    const term = new Terminal({
      theme: TERMINAL_THEME,
      fontSize: TERMINAL_FONT_SIZE,
      fontFamily: "'JetBrains Mono', ui-monospace, monospace",
      cursorBlink: true,
      convertEol: true,
      scrollback: 5_000,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(container);
    fit.fit();

    setStatus('opening');
    sendRaw({ t: 'term-open', termId, cols: term.cols, rows: term.rows });

    const input = term.onData((data) => sendRaw({ t: 'term-input', termId, data }));

    const unsubscribe = onTerminal((msg: ServerMsg) => {
      if (!('termId' in msg) || msg.termId !== termId) return;
      if (msg.t === 'term-opened') setStatus('open');
      if (msg.t === 'term-data') term.write(msg.data);
      if (msg.t === 'term-exit') {
        setStatus('closed');
        term.writeln(`\r\n\x1b[38;5;209m${msg.reason}\x1b[0m`);
      }
    });

    let debounce: ReturnType<typeof setTimeout> | undefined;
    const observer = new ResizeObserver(() => {
      clearTimeout(debounce);
      debounce = setTimeout(() => {
        fit.fit();
        sendRaw({ t: 'term-resize', termId, cols: term.cols, rows: term.rows });
      }, RESIZE_DEBOUNCE_MS);
    });
    observer.observe(container);

    return () => {
      clearTimeout(debounce);
      observer.disconnect();
      input.dispose();
      unsubscribe();
      sendRaw({ t: 'term-close', termId });
      term.dispose();
      setStatus('idle');
    };
  }, [active, connection, sendRaw, onTerminal]);

  return { containerRef, status };
}
