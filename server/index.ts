import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { ALLOW_REMOTE, HOST, PORT, isLoopback, resolveHarness, resolveStateDir } from './config.js';
import { isAllowedHost, isAllowedOrigin } from './origin.js';
import { resolveDistRoot, resolveStatic } from './static-path.js';
import { terminalStatus } from './terminals.js';
import { MAX_FRAME_BYTES, attach } from './ws.js';

const DIST = resolveDistRoot(path.dirname(fileURLToPath(import.meta.url)));

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
};

function guardBind(): void {
  if (isLoopback(HOST) || ALLOW_REMOTE) return;
  console.error(
    `[dflos-ui] refusing to bind ${HOST}: this bridge has no authentication and exposes a shell.\n` +
      `           Reach it over an SSH tunnel (ssh -L ${PORT}:127.0.0.1:${PORT} <box>), or put it behind\n` +
      `           an authenticating reverse proxy and set DFLOS_UI_ALLOW_REMOTE=1 to acknowledge.\n` +
      `           A same-box proxy needs neither: keep the loopback bind and name the public\n` +
      `           Host in DFLOS_UI_ALLOWED_HOSTS instead.`,
  );
  process.exit(1);
}

// This page can drive a shell, so framing it is a clickjacking path to RCE.
// The CSP connect-src stays loopback-only to match the WebSocket origin guard.
const SECURITY_HEADERS: Record<string, string> = {
  'x-frame-options': 'DENY',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
  'content-security-policy': [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self' data:",
    "connect-src 'self' ws://127.0.0.1:* ws://localhost:* wss://*",
    "frame-ancestors 'none'",
    "base-uri 'none'",
    "object-src 'none'",
  ].join('; '),
};

function serveStatic(req: http.IncomingMessage, res: http.ServerResponse): void {
  const requested = new URL(req.url ?? '/', 'http://localhost').pathname;
  const resolved = resolveStatic(DIST, requested);
  const target = resolved && fs.existsSync(resolved) && fs.statSync(resolved).isFile()
    ? resolved
    : path.join(DIST, 'index.html');

  if (!fs.existsSync(target)) {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('Build the SPA first: npm run build');
    return;
  }
  res.writeHead(200, {
    'content-type': MIME[path.extname(target)] ?? 'application/octet-stream',
    ...SECURITY_HEADERS,
  });
  fs.createReadStream(target).pipe(res);
}

async function main(): Promise<void> {
  guardBind();

  const server = http.createServer((req, res) => {
    if (req.url === '/healthz') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    if (!isAllowedHost(req.headers.host)) {
      res.writeHead(403, { 'content-type': 'text/plain' });
      res.end('Forbidden host');
      return;
    }
    serveStatic(req, res);
  });

  // Enforced by ws itself: the in-handler length check runs only after the
  // whole frame is already buffered, so it cannot bound memory on its own.
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_FRAME_BYTES });
  attach(wss);

  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname !== '/ws' || !isAllowedOrigin(req.headers.origin) || !isAllowedHost(req.headers.host)) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });

  const harness = resolveHarness();
  const term = await terminalStatus();
  const state = resolveStateDir();

  server.listen(PORT, HOST, () => {
    console.log(`[dflos-ui] http://${HOST}:${PORT}`);
    console.log(`[dflos-ui] harness: ${harness.cmd ?? 'NOT FOUND — set DFLOS_HARNESS_CMD'}`);
    console.log(`[dflos-ui] terminal: ${term.enabled ? 'on' : `off (${term.reason})`}`);
    console.log(`[dflos-ui] state: ${state.dir}${state.fallback ? ' (FALLBACK)' : ''}`);
    // The fallback keeps a dev box running, but on a service install it means
    // the service user cannot reach $DFLOS_HOME/.memory. The session list then
    // looks empty rather than broken, so the only warning is this one.
    if (state.fallback) {
      console.warn(
        `[dflos-ui] WARNING: ${state.preferred} is not usable (${state.reason}).\n` +
          `           Transcripts go to the HOME of this user instead, so earlier sessions disappear\n` +
          `           from the list. Give the service user write access to that directory, and the\n` +
          `           traverse bit on its parent, then restart.`,
      );
    }
  });
}

void main();
