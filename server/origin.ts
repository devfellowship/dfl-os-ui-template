const LOOPBACK_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

function extra(): string[] {
  return (process.env.DFLOS_UI_ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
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
  if (extra().includes(origin)) return true;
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
 * loopback literal closes the path that the Origin check alone leaves open.
 */
export function isAllowedHost(host: string | undefined): boolean {
  if (!host) return false;
  if (process.env.DFLOS_UI_ALLOW_REMOTE === '1') return true;
  const hostname = host.replace(/:\d+$/, '');
  return LOOPBACK_HOSTNAMES.has(hostname);
}
