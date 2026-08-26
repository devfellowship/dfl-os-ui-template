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

/**
 * The name of the directory `tsconfig.server.json` emits the server into.
 * `resolveDistRoot` needs it to tell a source layout from a compiled one.
 */
export const SERVER_OUT_DIR = 'dist-server';

/**
 * Locates the SPA build directory from the directory of the running server file.
 *
 * The entrypoint runs from TWO layouts and the hop is not the same in both:
 *   dev   `<root>/server/index.ts`             -> up 1
 *   prod  `<root>/dist-server/server/index.js` -> up 2
 * A fixed `'..'` was correct for the first layout only, so `npm start` from a
 * compiled tree looked for `<root>/dist-server/dist` and served the 404 body.
 * Hopping by the NAME of the output directory is what makes both layouts land
 * on the same `<root>/dist`.
 */
export function resolveDistRoot(serverDir: string, outDirName: string = SERVER_OUT_DIR): string {
  const parent = path.dirname(serverDir);
  const root = path.basename(parent) === outDirName ? path.dirname(parent) : parent;
  return path.join(root, 'dist');
}
