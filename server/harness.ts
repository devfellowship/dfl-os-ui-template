import { spawn } from 'node:child_process';
import { HARNESS_WAIT_TIMEOUT_MS, SESSION_PREFIX, resolveHarness } from './config.js';

export interface TurnResult {
  text: string;
  /** True when the harness reported a handled failure rather than a reply. */
  error: boolean;
}

/**
 * One agent turn against the DFLOS harness driver contract
 * (dfl-os-installer/drivers/harness.md):
 *
 *     echo '<user text>' | <driver>.py --session <id>
 *         -> prints the assistant's final reply to stdout
 *
 * The contract is a single blocking turn, so there is nothing to stream: the
 * driver prints the whole reply at the end. A `⚠️`-prefixed reply is the
 * driver's handled-error channel and arrives on stdout with exit code 1, which
 * is why a non-zero exit with output is still a real reply.
 */
export function runTurn(sessionId: string, text: string, signal?: AbortSignal): Promise<TurnResult> {
  const { cmd } = resolveHarness();
  if (!cmd) {
    return Promise.resolve({
      text: '⚠️ DFLOS harness driver not found. Set DFLOS_HARNESS_CMD or install the harness module.',
      error: true,
    });
  }

  return new Promise((resolve) => {
    const child = spawn('python3', [cmd, '--session', `${SESSION_PREFIX}${sessionId}`], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    let settled = false;

    const finish = (result: TurnResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      resolve(result);
    };

    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      finish({
        text: `⚠️ DFLOS harness turn exceeded ${HARNESS_WAIT_TIMEOUT_MS / 1000}s and was stopped.`,
        error: true,
      });
    }, HARNESS_WAIT_TIMEOUT_MS);

    const onAbort = () => {
      child.kill('SIGKILL');
      finish({ text: '⚠️ Turn cancelled.', error: true });
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });

    child.on('error', (err) => {
      finish({ text: `⚠️ Could not start the DFLOS harness: ${err.message}`, error: true });
    });

    child.on('close', (code) => {
      const reply = stdout.trim();
      if (reply) {
        finish({ text: reply, error: reply.startsWith('⚠️') });
        return;
      }
      // No stdout at all means the driver never got to print its own handled
      // error, so the stderr tail is the only thing that names the cause.
      const tail = stderr.trim().slice(-400);
      finish({
        text: `⚠️ DFLOS harness produced no output (exit ${code}).${tail ? ` ${tail}` : ''}`,
        error: true,
      });
    });

    child.stdin.end(text, 'utf8');
  });
}
