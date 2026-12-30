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

/**
 * Stream a file and compute its SHA-256 hex digest without buffering the whole file in memory.
 * @param {string} filePath
 * @returns {Promise<string>}
 */
export function hashFile(filePath) {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    const stream = createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

/**
 * Hash a deterministic subset of environment variables.
 * @param {Record<string, string | undefined>} env
 * @param {string[]} keys
 * @returns {string}
 */
export function hashEnvSubset(env, keys) {
  const sorted = [...new Set(keys)].sort();
  /** @type {Record<string, string | null>} */
  const subset = {};
  for (const key of sorted) {
    subset[key] = Object.prototype.hasOwnProperty.call(env, key) && env[key] !== undefined
      ? String(env[key])
      : null;
  }
  return hashJson(subset);
}

/**
 * Combine multiple tagged entries into a single collision-resistant SHA-256 digest.
 * Each entry is length-prefixed so boundary shifts cannot collide.
 * @param {Array<[string, unknown]>} entries
 * @returns {string}
 */
export function hashComposite(entries) {
  const hash = createHash('sha256');
  for (const [tag, value] of entries) {
    const serialized = typeof value === 'string' ? value : canonicalizeJson(value);
    const tagBuf = Buffer.from(tag, 'utf8');
    const valBuf = Buffer.from(serialized, 'utf8');
    hash.update(`${tagBuf.length}:`);
    hash.update(tagBuf);
    hash.update(`=${valBuf.length}:`);
    hash.update(valBuf);
    hash.update('\n');
  }
  return hash.digest('hex');
}
