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
