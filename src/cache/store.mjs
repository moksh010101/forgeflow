import { join } from 'node:path';
import { readFile, stat } from 'node:fs/promises';
import { atomicWriteJson, atomicWriteText, ensureDir, pathExists, readJsonOr, safeRemove } from '../utils/fs.mjs';
import { hashString } from '../utils/hash.mjs';
import { CacheError } from '../errors.mjs';

/**
 * Content-addressed local cache store with sharded SHA-256 directories.
 */
export class CacheStore {
  /**
   * @param {string} rootDir
   * @param {{ maxSizeBytes?: number, maxAgeMs?: number }} [options]
   */
  constructor(rootDir, options = {}) {
    this.rootDir = rootDir;
    this.objectsDir = join(rootDir, 'objects');
    this.indexFile = join(rootDir, 'index.json');
    this.maxSizeBytes = options.maxSizeBytes ?? 100 * 1024 * 1024;
    this.maxAgeMs = options.maxAgeMs ?? 30 * 24 * 60 * 60 * 1000;
    /** @type {{ version: number, hits: number, misses: number, entries: Record<string, { size: number, createdAt: number, lastAccess: number, digest: string, meta?: Record<string, unknown> }> } | null} */
    this._index = null;
  }

  /**
   * Resolve the sharded filesystem path for a cache key.
   * @param {string} key
   * @returns {string}
   */
  entryPath(key) {
    if (!key || typeof key !== 'string') {
      throw new CacheError('Cache key must be a non-empty string');
    }
    const safeKey = /^[a-f0-9]{16,64}$/i.test(key) ? key.toLowerCase() : hashString(key);
    return join(this.objectsDir, safeKey.slice(0, 2), `${safeKey}.json`);
  }

  /**
   * Ensure cache directories exist and index is loaded.
   */
  async init() {
    await ensureDir(this.objectsDir);
    if (!this._index) {
      this._index = await readJsonOr(this.indexFile, {
        version: 1,
        hits: 0,
        misses: 0,
        entries: {},
      });
    }
  }
}
