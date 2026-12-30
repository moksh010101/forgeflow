import { spawn } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { TimeoutError } from '../errors.mjs';
import { parseDuration } from '../utils/duration.mjs';

/**
 * @typedef {Object} TaskResult
 * @property {string} id
 * @property {'passed' | 'failed' | 'cached' | 'skipped' | 'dry-run'} status
 * @property {number | null} exitCode
 * @property {string | null} signal
 * @property {number} durationMs
 * @property {string} stdout
 * @property {string} stderr
 * @property {number} attempts
 * @property {boolean} timedOut
 * @property {boolean} aborted
 * @property {unknown} [output]
 * @property {string} [cacheKey]
 * @property {string} [reason]
 * @property {Error} [error]
 */

/**
 * Return the trailing `maxLines` lines from a text blob.
 * @param {string} text
 * @param {number} [maxLines=20]
 * @returns {string}
 */
export function tailOutput(text, maxLines = 20) {
  if (!text) return '';
  const lines = text.split(/\r?\n/);
  return lines.slice(-maxLines).join('\n');
}

/**
 * Spawn a shell command and collect result metadata.
 * @param {string} taskId
 * @param {string} command
 * @param {{
 *   cwd?: string,
 *   env?: Record<string, string | undefined>,
 *   shell?: boolean | string,
 *   timeoutMs?: number,
 *   signal?: AbortSignal,
 *   onStdout?: (chunk: string) => void,
 *   onStderr?: (chunk: string) => void
 * }} [options]
 * @returns {Promise<TaskResult>}
 */
export function executeCommand(taskId, command, options = {}) {
  const start = performance.now();
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let aborted = false;
    let settled = false;

    const child = spawn(command, {
      cwd: options.cwd ?? process.cwd(),
      env: { ...process.env, ...(options.env ?? {}) },
      shell: options.shell ?? true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    /** @type {ReturnType<typeof setTimeout> | undefined} */
    let timer;

    const finish = (/** @type {Partial<TaskResult>} */ extra) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      options.signal?.removeEventListener('abort', onAbort);
      const durationMs = Math.max(0, performance.now() - start);
      resolve({
        id: taskId,
        status: extra.status ?? (extra.exitCode === 0 ? 'passed' : 'failed'),
        exitCode: extra.exitCode ?? null,
        signal: extra.signal ?? null,
        durationMs,
        stdout,
        stderr,
        attempts: 1,
        timedOut,
        aborted,
        ...(extra.error ? { error: extra.error } : {}),
      });
    };

    const onAbort = () => {
      aborted = true;
      child.kill('SIGTERM');
      setTimeout(() => child.kill('SIGKILL'), 250).unref?.();
    };

    if (options.signal) {
      if (options.signal.aborted) {
        onAbort();
      } else {
        options.signal.addEventListener('abort', onAbort, { once: true });
      }
    }

    if (options.timeoutMs && options.timeoutMs > 0) {
      timer = setTimeout(() => {
        timedOut = true;
        child.kill('SIGTERM');
        setTimeout(() => child.kill('SIGKILL'), 250).unref?.();
      }, options.timeoutMs);
      timer.unref?.();
    }

    child.stdout?.on('data', (chunk) => {
      const text = chunk.toString('utf8');
      stdout += text;
      options.onStdout?.(text);
    });
    child.stderr?.on('data', (chunk) => {
      const text = chunk.toString('utf8');
      stderr += text;
      options.onStderr?.(text);
    });
    child.on('error', (err) => {
      finish({ status: 'failed', exitCode: null, error: err });
    });
    child.on('close', (code, signal) => {
      if (timedOut) {
        finish({
          status: 'failed',
          exitCode: code,
          signal,
          error: new TimeoutError(`Task "${taskId}" timed out after ${options.timeoutMs}ms`, {
            taskId,
            timeoutMs: options.timeoutMs,
          }),
        });
      } else if (aborted) {
        finish({
          status: 'failed',
          exitCode: code,
          signal,
          error: new Error(`Task "${taskId}" was aborted`),
        });
      } else {
        finish({ status: code === 0 ? 'passed' : 'failed', exitCode: code, signal });
      }
    });
  });
}
