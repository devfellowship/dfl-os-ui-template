const LOOPBACK_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

function list(name: string): string[] {
  return (process.env[name] ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

/**
 * Splits a Host header value into a hostname and an optional port.
 *
 * A bare IPv6 literal (`::1`) is all colons and no port, while a bracketed one
 * (`[::1]:7801`) carries both. A single `replace(/:\d+$/, '')` cannot tell the
 * two apart and turns `::1` into `::`, so the bracket form is matched first.
 */
function split(value: string): { hostname: string; port: string | null } {
  const bracketed = /^(\[[^\]]*\])(?::(\d+))?$/.exec(value);
  if (bracketed) return { hostname: bracketed[1], port: bracketed[2] ?? null };
  const named = /^([^:]+):(\d+)$/.exec(value);
  if (named) return { hostname: named[1], port: named[2] };
  return { hostname: value, port: null };
}

/**
 * A WebSocket upgrade is NOT subject to the same-origin policy, and this bridge
 * has no auth by design. Without this check any page the operator happens to
 * visit could open ws://127.0.0.1:7801 from their browser and drive the
 * terminal panel — remote code execution on the DFLOS box from a drive-by tab.
 * The Origin header is the one thing the browser sets and a page cannot forge,
 * so it is what the allowlist is built on.
 *
 * A missing Origin (curl, a native client, a unit test) is allowed: only
 * browsers send it, and only browsers are the threat this guards against.
 */
export function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin) return true;
  if (list('DFLOS_UI_ALLOWED_ORIGINS').includes(origin)) return true;
  try {
    const url = new URL(origin);
    return LOOPBACK_HOSTNAMES.has(url.hostname);
  } catch {
    return false;
  }
}

/**
 * Blocks DNS rebinding: an attacker-controlled name that resolves to 127.0.0.1
 * carries an attacker Origin but also an attacker Host, so pinning Host to a
 * known name closes the path that the Origin check alone leaves open.
 *
 * DFLOS_UI_ALLOW_REMOTE deliberately has NO effect here. It used to grant every
 * Host, which fused two unrelated decisions into one switch: "may the socket
 * bind off loopback" and "which names may address this server". A same-box
 * reverse proxy needs the second and must never get the first. Splitting them
 * lets the bridge answer a public name while it still binds 127.0.0.1 only, and
 * it keeps the rebinding guard armed for every Host the operator did not name.
 *
 * An allowlist entry with a port pins that port. An entry without a port
 * accepts any port, because a proxy usually forwards the public Host verbatim.
 */
export function isAllowedHost(host: string | undefined): boolean {
  if (!host) return false;
  const candidate = split(host.trim().toLowerCase());
  if (LOOPBACK_HOSTNAMES.has(candidate.hostname)) return true;

  return list('DFLOS_UI_ALLOWED_HOSTS').some((entry) => {
    const allowed = split(entry.toLowerCase());
    if (allowed.hostname !== candidate.hostname) return false;
    return allowed.port === null || allowed.port === candidate.port;
  });
}
