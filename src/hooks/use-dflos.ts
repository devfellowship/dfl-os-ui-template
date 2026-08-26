import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ClientMsg,
  HarnessInfo,
  Message,
  ServerMsg,
  SessionSummary,
  TerminalInfo,
} from '../../shared/protocol';
import { PING_INTERVAL_MS, RECONNECT_DELAY_MS } from '../consts/connection';
import type { ConnectionState, Dflos } from '../types/dflos';
import { socketUrl } from '../utils/socket-url';

export function useDflos(): Dflos {
  const [connection, setConnection] = useState<ConnectionState>('connecting');
  const [harness, setHarness] = useState<HarnessInfo | null>(null);
  const [terminal, setTerminal] = useState<TerminalInfo | null>(null);
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const socketRef = useRef<WebSocket | null>(null);
  const activeIdRef = useRef<string | null>(null);
  const terminalHandlers = useRef(new Set<(msg: ServerMsg) => void>());

  activeIdRef.current = activeId;

  const sendRaw = useCallback((msg: ClientMsg) => {
    const socket = socketRef.current;
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(msg));
  }, []);

  useEffect(() => {
    let disposed = false;
    let ping: ReturnType<typeof setInterval> | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;

    const apply = (msg: ServerMsg) => {
      switch (msg.t) {
        case 'ready':
          setHarness(msg.harness);
          setTerminal(msg.terminal);
          setSessions(msg.sessions);
          break;
        case 'sessions':
          setSessions(msg.sessions);
          break;
        case 'session-history':
          if (msg.sessionId === activeIdRef.current) setMessages(msg.messages);
          break;
        case 'turn-start':
          if (msg.sessionId === activeIdRef.current) {
            setMessages((prev) => [...prev, msg.message]);
            setPending(true);
          }
          break;
        case 'turn-end':
          if (msg.sessionId === activeIdRef.current) {
            setMessages((prev) => [...prev, msg.message]);
            setPending(false);
          }
          break;
        case 'error':
          setError(msg.message);
          setPending(false);
          break;
        default:
          break;
      }
    };

    const connect = () => {
      if (disposed) return;
      setConnection('connecting');
      const socket = new WebSocket(socketUrl(window.location));
      socketRef.current = socket;

      socket.onopen = () => {
        setConnection('open');
        setError(null);
        socket.send(JSON.stringify({ t: 'hello' } satisfies ClientMsg));
        ping = setInterval(() => socket.send(JSON.stringify({ t: 'ping' } satisfies ClientMsg)), PING_INTERVAL_MS);
      };

      socket.onmessage = (event) => {
        const msg = JSON.parse(event.data as string) as ServerMsg;
        if (msg.t.startsWith('term-')) {
          for (const handler of terminalHandlers.current) handler(msg);
          return;
        }
        apply(msg);
      };

      socket.onclose = () => {
        clearInterval(ping);
        setConnection('closed');
        setPending(false);
        if (!disposed) retry = setTimeout(connect, RECONNECT_DELAY_MS);
      };
    };

    connect();
    return () => {
      disposed = true;
      clearInterval(ping);
      clearTimeout(retry);
      socketRef.current?.close();
    };
  }, []);

  const openSession = useCallback(
    (id: string) => {
      setActiveId(id);
      setMessages([]);
      setPending(false);
      setError(null);
      sendRaw({ t: 'session-open', sessionId: id });
    },
    [sendRaw],
  );

  // The server mints ids, so a create is followed by a `sessions` broadcast and
  // the newest entry is the one to focus. Clearing activeId first is what makes
  // this fire; a session created in another tab never steals focus here.
  useEffect(() => {
    if (activeId === null && sessions.length > 0) openSession(sessions[0].id);
  }, [activeId, sessions, openSession]);

  const createSession = useCallback(() => {
    setActiveId(null);
    sendRaw({ t: 'session-create' });
  }, [sendRaw]);

  const deleteSession = useCallback(
    (id: string) => {
      if (id === activeIdRef.current) {
        setActiveId(null);
        setMessages([]);
      }
      sendRaw({ t: 'session-delete', sessionId: id });
    },
    [sendRaw],
  );

  const send = useCallback(
    (text: string) => {
      const id = activeIdRef.current;
      if (!id || !text.trim()) return;
      setError(null);
      sendRaw({ t: 'send', sessionId: id, text });
    },
    [sendRaw],
  );

  const onTerminal = useCallback((handler: (msg: ServerMsg) => void) => {
    terminalHandlers.current.add(handler);
    return () => {
      terminalHandlers.current.delete(handler);
    };
  }, []);

  return {
    connection,
    harness,
    terminal,
    sessions,
    activeId,
    messages,
    pending,
    error,
    createSession,
    openSession,
    deleteSession,
    send,
    sendRaw,
    onTerminal,
  };
}
