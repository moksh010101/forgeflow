import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';

/**
 * Compute SHA-256 hex digest of a string or Uint8Array.
 * @param {string | Uint8Array} input
 * @param {'hex' | 'base64'} [encoding='hex']
 * @returns {string}
 */
export function hashString(input, encoding = 'hex') {
  return createHash('sha256').update(input).digest(encoding);
}

/**
 * Compute SHA-256 hex digest of a raw Buffer/Uint8Array.
 * @param {Uint8Array} buffer
 * @returns {string}
 */
export function hashBuffer(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

/**
 * Shorten a digest for human display.
 * @param {string} digest
 * @param {number} [length=12]
 * @returns {string}
 */
export function shortHash(digest, length = 12) {
  return digest.slice(0, Math.max(4, length));
}

/**
 * Deterministically serialize any JSON-compatible value with sorted object keys.
 * @param {unknown} value
 * @returns {string}
 */
export function canonicalizeJson(value) {
  if (value === null || value === undefined) {
    return 'null';
  }
  if (typeof value === 'boolean' || typeof value === 'number') {
    if (typeof value === 'number' && !Number.isFinite(value)) {
      return 'null';
    }
    return JSON.stringify(value);
  }
  if (typeof value === 'string') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalizeJson(item)).join(',')}]`;
  }
  if (typeof value === 'object') {
    const record = /** @type {Record<string, unknown>} */ (value);
    const keys = Object.keys(record)
      .filter((k) => record[k] !== undefined)
      .sort();
    const parts = keys.map((k) => `${JSON.stringify(k)}:${canonicalizeJson(record[k])}`);
    return `{${parts.join(',')}}`;
  }
  return JSON.stringify(String(value));
}

/**
 * Compute SHA-256 hex digest of a value using canonical JSON serialization.
 * @param {unknown} value
 * @returns {string}
 */
export function hashJson(value) {
  return hashString(canonicalizeJson(value));
}
