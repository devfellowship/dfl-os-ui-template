import path from 'node:path';

/**
 * Resolves a request path inside the build directory, or null when it escapes.
 *
 * `startsWith(root)` alone is not containment: `/srv/dist/../dist-private/x`
 * joins to `/srv/dist-private/x`, which still has the root as a string prefix.
 * Comparing against root + separator is what actually pins the path inside.
 */
export function resolveStatic(root: string, requestPath: string): string | null {
  const resolved = path.join(root, requestPath);
  return resolved.startsWith(root + path.sep) ? resolved : null;
}
