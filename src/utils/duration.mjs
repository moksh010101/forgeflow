import { ValidationError } from '../errors.mjs';

const UNIT_MS = Object.freeze({
  ms: 1,
  s: 1000,
  sec: 1000,
  secs: 1000,
  m: 60_000,
  min: 60_000,
  mins: 60_000,
  h: 3_600_000,
  hr: 3_600_000,
  hrs: 3_600_000,
  d: 86_400_000,
});

/**
 * Parse a human-readable duration string (e.g. "500ms", "2s", "1m30s") into milliseconds.
 * Numbers are treated as milliseconds.
 * @param {string | number} input
 * @returns {number}
 */
export function parseDuration(input) {
  if (typeof input === 'number') {
    if (!Number.isFinite(input) || input < 0) {
      throw new ValidationError(`Invalid numeric duration: ${input}`);
    }
    return Math.round(input);
  }
  if (typeof input !== 'string') {
    throw new ValidationError(`Duration must be a string or number, got ${typeof input}`);
  }
  const trimmed = input.trim().toLowerCase();
  if (!trimmed) {
    throw new ValidationError('Duration string cannot be empty');
  }
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    return Math.round(Number(trimmed));
  }
  const tokenRe = /(\d+(?:\.\d+)?)\s*(ms|secs|sec|s|mins|min|m|hrs|hr|h|d)/g;
  let total = 0;
  let consumed = 0;
  let match;
  while ((match = tokenRe.exec(trimmed)) !== null) {
    const gap = trimmed.slice(consumed, match.index);
    if (gap.trim().length > 0) {
      throw new ValidationError(`Invalid duration syntax: "${input}"`);
    }
    const value = Number(match[1]);
    const unit = match[2];
    total += value * UNIT_MS[unit];
    consumed = match.index + match[0].length;
  }
  if (consumed === 0 || trimmed.slice(consumed).trim().length > 0) {
    throw new ValidationError(`Invalid duration syntax: "${input}"`);
  }
  return Math.round(total);
}

/**
 * Format milliseconds into a readable duration string.
 * @param {number} ms
 * @param {{ verbose?: boolean, maxUnits?: number }} [options]
 * @returns {string}
 */
export function formatDuration(ms, options = {}) {
  const safeMs = Math.max(0, Math.round(ms));
  const verbose = Boolean(options.verbose);
  const maxUnits = options.maxUnits ?? 2;

  if (safeMs < 1000) {
    return verbose ? `${safeMs} millisecond${safeMs === 1 ? '' : 's'}` : `${safeMs}ms`;
  }

  const units = [
    { label: 'd', full: 'day', value: 86_400_000 },
    { label: 'h', full: 'hour', value: 3_600_000 },
    { label: 'm', full: 'minute', value: 60_000 },
    { label: 's', full: 'second', value: 1000 },
    { label: 'ms', full: 'millisecond', value: 1 },
  ];

  let remaining = safeMs;
  const parts = [];
  for (const unit of units) {
    if (remaining >= unit.value) {
      const count = Math.floor(remaining / unit.value);
      remaining %= unit.value;
      parts.push(
        verbose
          ? `${count} ${unit.full}${count === 1 ? '' : 's'}`
          : `${count}${unit.label}`,
      );
      if (parts.length >= maxUnits) break;
    }
  }
  return parts.join(verbose ? ', ' : '');
}

/**
 * Parse a duration returning null on invalid input instead of throwing.
 * @param {string | number} input
 * @returns {number | null}
 */
export function tryParseDuration(input) {
  try {
    return parseDuration(input);
  } catch {
    return null;
  }
}

/**
 * Format milliseconds with fractional seconds for short task timings (e.g. "1.23s").
 * @param {number} ms
 * @returns {string}
 */
export function formatElapsed(ms) {
  const safe = Math.max(0, ms);
  if (safe < 1000) return `${Math.round(safe)}ms`;
  if (safe < 60_000) return `${(safe / 1000).toFixed(safe < 10_000 ? 2 : 1)}s`;
  return formatDuration(safe, { maxUnits: 2 });
}
