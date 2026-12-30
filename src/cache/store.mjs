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
      try {
        const loaded = await readJsonOr(this.indexFile, null);
        if (loaded && typeof loaded === 'object' && loaded.entries && typeof loaded.entries === 'object') {
          this._index = loaded;
        } else {
          this._index = { version: 1, hits: 0, misses: 0, entries: {} };
        }
      } catch {
        this._index = { version: 1, hits: 0, misses: 0, entries: {} };
      }
    }
  }

  /**
   * Check if a cache key exists in the store.
   * @param {string} key
   * @returns {Promise<boolean>}
   */
  async has(key) {
    await this.init();
    if (!this._index?.entries[key]) return false;
    return pathExists(this.entryPath(key));
  }

  /**
   * Store a JSON-serializable payload under a content-addressed key.
   * @param {string} key
   * @param {unknown} value
   * @param {Record<string, unknown>} [meta]
   * @returns {Promise<{ key: string, size: number, digest: string }>}
   */
  async set(key, value, meta = {}) {
    await this.init();
    const payload = JSON.stringify({ key, value, meta, storedAt: Date.now() });
    const digest = hashString(payload);
    const file = this.entryPath(key);
    await atomicWriteText(file, payload);
    const st = await stat(file);
    const now = Date.now();
    this._index.entries[key] = {
      size: st.size,
      createdAt: now,
      lastAccess: now,
      digest,
      meta,
    };
    await this._saveIndex();
    await this.evictIfNeeded();
    return { key, size: st.size, digest };
  }

  /**
   * Retrieve a cached payload by key, updating hit/miss counters and LRU timestamp.
   * @param {string} key
   * @returns {Promise<{ value: any, meta: Record<string, unknown>, storedAt: number, digest: string } | null>}
   */
  async get(key) {
    await this.init();
    const entry = this._index.entries[key];
    const file = this.entryPath(key);
    if (!entry || !(await pathExists(file))) {
      this._index.misses += 1;
      await this._saveIndex();
      return null;
    }
    const raw = await readFile(file, 'utf8');
    if (hashString(raw) !== entry.digest) {
      delete this._index.entries[key];
      await safeRemove(file);
      this._index.misses += 1;
      await this._saveIndex();
      return null;
    }
    entry.lastAccess = Date.now();
    this._index.hits += 1;
    await this._saveIndex();
    const parsed = JSON.parse(raw);
    return { value: parsed.value, meta: parsed.meta ?? {}, storedAt: parsed.storedAt, digest: entry.digest };
  }

  /**
   * Remove a single cache entry by key.
   * @param {string} key
   * @returns {Promise<boolean>}
   */
  async remove(key) {
    await this.init();
    const existed = Boolean(this._index.entries[key]);
    delete this._index.entries[key];
    await safeRemove(this.entryPath(key));
    await this._saveIndex();
    return existed;
  }

  /**
   * List all indexed cache keys sorted by most recently accessed first.
   * @returns {Promise<Array<{ key: string, size: number, createdAt: number, lastAccess: number, digest: string, meta?: Record<string, unknown> }>>}
   */
  async listEntries() {
    await this.init();
    return Object.entries(this._index.entries)
      .map(([key, info]) => ({ key, ...info }))
      .sort((a, b) => b.lastAccess - a.lastAccess);
  }

  async _saveIndex() {
    await atomicWriteJson(this.indexFile, this._index);
  }

  /**
   * Evict least-recently-used entries until total size is within `maxSizeBytes`.
   * @returns {Promise<string[]>}
   */
  async evictIfNeeded() {
    await this.init();
    const entries = await this.listEntries();
    let total = entries.reduce((sum, e) => sum + e.size, 0);
    /** @type {string[]} */
    const evicted = [];
    if (total <= this.maxSizeBytes) return evicted;

    const oldestFirst = [...entries].sort((a, b) => a.lastAccess - b.lastAccess);
    for (const entry of oldestFirst) {
      if (total <= this.maxSizeBytes) break;
      await safeRemove(this.entryPath(entry.key));
      delete this._index.entries[entry.key];
      total -= entry.size;
      evicted.push(entry.key);
    }
    if (evicted.length > 0) await this._saveIndex();
    return evicted;
  }

  /**
   * Remove entries older than `maxAgeMs` (defaults to store configuration).
   * @param {number} [maxAgeMs]
   * @returns {Promise<{ removed: number, freedBytes: number }>}
   */
  async prune(maxAgeMs = this.maxAgeMs) {
    await this.init();
    const cutoff = Date.now() - maxAgeMs;
    let removed = 0;
    let freedBytes = 0;
    for (const [key, entry] of Object.entries(this._index.entries)) {
      if (entry.lastAccess < cutoff) {
        await safeRemove(this.entryPath(key));
        delete this._index.entries[key];
        removed += 1;
        freedBytes += entry.size;
      }
    }
    if (removed > 0) await this._saveIndex();
    return { removed, freedBytes };
  }

  /**
   * Return cache statistics including entry count, byte usage, and hit ratio.
   * @returns {Promise<{ entries: number, totalBytes: number, hits: number, misses: number, hitRate: number, rootDir: string }>}
   */
  async stats() {
    await this.init();
    const list = Object.values(this._index.entries);
    const totalBytes = list.reduce((sum, e) => sum + e.size, 0);
    const totalLookups = this._index.hits + this._index.misses;
    return {
      entries: list.length,
      totalBytes,
      hits: this._index.hits,
      misses: this._index.misses,
      hitRate: totalLookups > 0 ? this._index.hits / totalLookups : 0,
      rootDir: this.rootDir,
    };
  }

  /**
   * Verify SHA-256 integrity of all indexed entries and remove any missing/corrupt items.
   * @returns {Promise<{ checked: number, corrupt: string[] }>}
   */
  async verify() {
    await this.init();
    /** @type {string[]} */
    const corrupt = [];
    const keys = Object.keys(this._index.entries);
    for (const key of keys) {
      const entry = this._index.entries[key];
      const file = this.entryPath(key);
      if (!(await pathExists(file))) {
        corrupt.push(key);
        delete this._index.entries[key];
        continue;
      }
      const raw = await readFile(file, 'utf8');
      if (hashString(raw) !== entry.digest) {
        corrupt.push(key);
        await safeRemove(file);
        delete this._index.entries[key];
      }
    }
    if (corrupt.length > 0) await this._saveIndex();
    return { checked: keys.length, corrupt };
  }

  /**
   * Wipe all cached entries and reset counters.
   */
  async clear() {
    await safeRemove(this.rootDir);
    this._index = { version: 1, hits: 0, misses: 0, entries: {} };
    await ensureDir(this.objectsDir);
    await this._saveIndex();
  }
}
