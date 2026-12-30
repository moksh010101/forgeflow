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
 * Truncate captured text beyond `maxBytes` keeping the trailing portion.
 * @param {string} text
 * @param {number} [maxBytes=1048576]
 * @returns {string}
 */
export function capOutput(text, maxBytes = 1024 * 1024) {
  if (text.length <= maxBytes) return text;
  return `...[truncated]\n${text.slice(text.length - maxBytes)}`;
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

/**
 * Execute an in-process JavaScript task function with AbortController & timeout support.
 * @param {string} taskId
 * @param {(ctx: { taskId: string, cwd: string, env: Record<string, string | undefined>, signal: AbortSignal, log: (msg: string) => void, outputs: Record<string, any> }) => unknown} fn
 * @param {{
 *   cwd?: string,
 *   env?: Record<string, string | undefined>,
 *   timeoutMs?: number,
 *   signal?: AbortSignal,
 *   outputs?: Record<string, any>,
 *   onStdout?: (chunk: string) => void,
 *   onStderr?: (chunk: string) => void
 * }} [options]
 * @returns {Promise<TaskResult>}
 */
export async function executeFunction(taskId, fn, options = {}) {
  const start = performance.now();
  const controller = new AbortController();
  let stdout = '';
  let stderr = '';
  let timedOut = false;
  let aborted = false;

  const onParentAbort = () => {
    aborted = true;
    controller.abort(options.signal?.reason);
  };
  if (options.signal) {
    if (options.signal.aborted) onParentAbort();
    else options.signal.addEventListener('abort', onParentAbort, { once: true });
  }

  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  const timeoutPromise = options.timeoutMs && options.timeoutMs > 0
    ? new Promise((_, reject) => {
        timer = setTimeout(() => {
          timedOut = true;
          const err = new TimeoutError(`Task "${taskId}" timed out after ${options.timeoutMs}ms`, {
            taskId,
            timeoutMs: options.timeoutMs,
          });
          controller.abort(err);
          reject(err);
        }, options.timeoutMs);
        timer.unref?.();
      })
    : null;

  const log = (/** @type {string} */ msg) => {
    const line = `${String(msg)}\n`;
    stdout += line;
    options.onStdout?.(line);
  };

  try {
    const callPromise = Promise.resolve().then(() =>
      fn({
        taskId,
        cwd: options.cwd ?? process.cwd(),
        env: { ...process.env, ...(options.env ?? {}) },
        signal: controller.signal,
        log,
        outputs: options.outputs ?? {},
      }),
    );
    const output = timeoutPromise
      ? await Promise.race([callPromise, timeoutPromise])
      : await callPromise;
    return {
      id: taskId,
      status: 'passed',
      exitCode: 0,
      signal: null,
      durationMs: Math.max(0, performance.now() - start),
      stdout,
      stderr,
      attempts: 1,
      timedOut: false,
      aborted: false,
      output,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    stderr += `${message}\n`;
    options.onStderr?.(`${message}\n`);
    return {
      id: taskId,
      status: 'failed',
      exitCode: 1,
      signal: null,
      durationMs: Math.max(0, performance.now() - start),
      stdout,
      stderr,
      attempts: 1,
      timedOut,
      aborted,
      error: err instanceof Error ? err : new Error(message),
    };
  } finally {
    if (timer) clearTimeout(timer);
    options.signal?.removeEventListener('abort', onParentAbort);
  }
}

/**
 * Execute a task definition (either `run` JS function or `cmd` shell command / command array).
 * @param {string} taskId
 * @param {Record<string, any>} task
 * @param {{
 *   cwd?: string,
 *   env?: Record<string, string | undefined>,
 *   signal?: AbortSignal,
 *   outputs?: Record<string, any>,
 *   onStdout?: (chunk: string) => void,
 *   onStderr?: (chunk: string) => void
 * }} [options]
 * @returns {Promise<TaskResult>}
 */
export async function executeTask(taskId, task, options = {}) {
  const timeoutMs = task.timeout !== undefined ? parseDuration(task.timeout) : undefined;
  const cwd = task.cwd ? task.cwd : options.cwd;
  const env = { ...(options.env ?? {}), ...(task.env ?? {}) };

  if (typeof task.run === 'function') {
    return executeFunction(taskId, task.run, {
      ...options,
      cwd,
      env,
      timeoutMs,
    });
  }

  if (Array.isArray(task.cmd)) {
    const start = performance.now();
    let stdout = '';
    let stderr = '';
    for (const part of task.cmd) {
      const res = await executeCommand(taskId, part, {
        ...options,
        cwd,
        env,
        shell: task.shell ?? true,
        timeoutMs,
      });
      stdout += res.stdout;
      stderr += res.stderr;
      if (res.status !== 'passed') {
        return { ...res, stdout, stderr, durationMs: Math.max(0, performance.now() - start) };
      }
    }
    return {
      id: taskId,
      status: 'passed',
      exitCode: 0,
      signal: null,
      durationMs: Math.max(0, performance.now() - start),
      stdout,
      stderr,
      attempts: 1,
      timedOut: false,
      aborted: false,
    };
  }

  return executeCommand(taskId, String(task.cmd ?? ''), {
    ...options,
    cwd,
    env,
    shell: task.shell ?? true,
    timeoutMs,
  });
}

/**
 * Build a standardized TaskResult object for synthetic states (cached, skipped, dry-run).
 * @param {string} id
 * @param {'passed' | 'failed' | 'cached' | 'skipped' | 'dry-run'} status
 * @param {Partial<TaskResult>} [extra]
 * @returns {TaskResult}
 */
export function makeTaskResult(id, status, extra = {}) {
  return {
    id,
    status,
    exitCode: extra.exitCode ?? (status === 'failed' ? 1 : 0),
    signal: extra.signal ?? null,
    durationMs: extra.durationMs ?? 0,
    stdout: extra.stdout ?? '',
    stderr: extra.stderr ?? '',
    attempts: extra.attempts ?? 0,
    timedOut: extra.timedOut ?? false,
    aborted: extra.aborted ?? false,
    ...(extra.output !== undefined ? { output: extra.output } : {}),
    ...(extra.cacheKey ? { cacheKey: extra.cacheKey } : {}),
    ...(extra.reason ? { reason: extra.reason } : {}),
    ...(extra.error ? { error: extra.error } : {}),
  };
}
