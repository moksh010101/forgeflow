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
