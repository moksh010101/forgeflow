import { parseDuration } from '../utils/duration.mjs';

/**
 * @typedef {Object} RetryConfig
 * @property {number} [attempts] Number of retries after the initial attempt (default 0)
 * @property {'fixed' | 'linear' | 'exponential'} [strategy]
 * @property {number | string} [delay]
 * @property {number | string} [maxDelay]
 * @property {boolean | number} [jitter]
 * @property {number[]} [retryOnExitCodes]
 * @property {(err: unknown, attempt: number) => boolean} [retryIf]
 */

/**
 * Normalize numeric or object retry configuration into resolved millisecond values.
 * @param {number | RetryConfig | undefined} input
 * @returns {{
 *   attempts: number,
 *   strategy: 'fixed' | 'linear' | 'exponential',
 *   delayMs: number,
 *   maxDelayMs: number,
 *   jitterFactor: number,
 *   retryOnExitCodes: number[] | null,
 *   retryIf?: (err: unknown, attempt: number) => boolean
 * }}
 */
export function normalizeRetryConfig(input) {
  if (!input) {
    return { attempts: 0, strategy: 'exponential', delayMs: 250, maxDelayMs: 30_000, jitterFactor: 0, retryOnExitCodes: null };
  }
  if (typeof input === 'number') {
    return {
      attempts: Math.max(0, Math.floor(input)),
      strategy: 'exponential',
      delayMs: 250,
      maxDelayMs: 30_000,
      jitterFactor: 0,
      retryOnExitCodes: null,
    };
  }
  const jitterFactor = input.jitter === true ? 0.25 : typeof input.jitter === 'number' ? Math.max(0, Math.min(1, input.jitter)) : 0;
  return {
    attempts: Math.max(0, Math.floor(input.attempts ?? 0)),
    strategy: input.strategy ?? 'exponential',
    delayMs: input.delay !== undefined ? parseDuration(input.delay) : 250,
    maxDelayMs: input.maxDelay !== undefined ? parseDuration(input.maxDelay) : 30_000,
    jitterFactor,
    retryOnExitCodes: Array.isArray(input.retryOnExitCodes) ? input.retryOnExitCodes : null,
    retryIf: input.retryIf,
  };
}

/**
 * Calculate the base delay (before jitter) for a 1-based retry number.
 * @param {number} retryIndex 1 for first retry, 2 for second retry, etc.
 * @param {{ strategy: 'fixed' | 'linear' | 'exponential', delayMs: number, maxDelayMs: number }} cfg
 * @returns {number}
 */
export function computeBaseDelay(retryIndex, cfg) {
  let raw = cfg.delayMs;
  if (cfg.strategy === 'linear') {
    raw = cfg.delayMs * retryIndex;
  } else if (cfg.strategy === 'exponential') {
    raw = cfg.delayMs * (2 ** Math.max(0, retryIndex - 1));
  }
  return Math.min(cfg.maxDelayMs, Math.max(0, Math.round(raw)));
}

/**
 * Apply capped jitter to a computed backoff delay using an injectable RNG.
 * @param {number} retryIndex
 * @param {{ strategy: 'fixed' | 'linear' | 'exponential', delayMs: number, maxDelayMs: number, jitterFactor: number }} cfg
 * @param {() => number} [randomFn=Math.random]
 * @returns {number}
 */
export function computeRetryDelay(retryIndex, cfg, randomFn = Math.random) {
  const base = computeBaseDelay(retryIndex, cfg);
  if (!cfg.jitterFactor || cfg.jitterFactor <= 0) {
    return base;
  }
  const spread = base * cfg.jitterFactor;
  const delta = (randomFn() * 2 - 1) * spread;
  return Math.min(cfg.maxDelayMs, Math.max(0, Math.round(base + delta)));
}

/**
 * Decide whether a failed attempt should be retried based on exit code and custom predicate.
 * @param {any} resultOrError
 * @param {number} attempt 1-based attempt number that just failed
 * @param {{ retryOnExitCodes: number[] | null, retryIf?: (err: unknown, attempt: number) => boolean }} cfg
 * @returns {boolean}
 */
export function isRetryable(resultOrError, attempt, cfg) {
  if (typeof cfg.retryIf === 'function') {
    return Boolean(cfg.retryIf(resultOrError, attempt));
  }
  if (cfg.retryOnExitCodes && cfg.retryOnExitCodes.length > 0) {
    const code = resultOrError?.exitCode;
    return typeof code === 'number' && cfg.retryOnExitCodes.includes(code);
  }
  return true;
}
