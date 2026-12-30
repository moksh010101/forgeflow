import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CacheStore } from '../src/cache/store.mjs';
import { safeRemove } from '../src/utils/fs.mjs';

describe('CacheStore eviction and pruning', () => {
  it('evicts least-recently-used entries when exceeding maxSizeBytes', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ff-lru-'));
    try {
      const store = new CacheStore(dir, { maxSizeBytes: 320 });
      await store.set('first', { data: 'a'.repeat(80) });
      await new Promise((r) => setTimeout(r, 10));
      await store.set('second', { data: 'b'.repeat(80) });
      await new Promise((r) => setTimeout(r, 10));
      await store.get('first'); // touch first so second becomes LRU
      await new Promise((r) => setTimeout(r, 10));
      await store.set('third', { data: 'c'.repeat(80) });

      assert.equal(await store.has('second'), false);
      assert.equal(await store.has('first'), true);
      assert.equal(await store.has('third'), true);
    } finally {
      await safeRemove(dir);
    }
  });

  it('prunes entries older than maxAgeMs', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ff-prune-'));
    try {
      const store = new CacheStore(dir);
      await store.set('old', { v: 1 });
      await new Promise((r) => setTimeout(r, 25));
      const res = await store.prune(5);
      assert.equal(res.removed, 1);
      assert.ok(res.freedBytes > 0);
      assert.equal(await store.has('old'), false);
    } finally {
      await safeRemove(dir);
    }
  });
});
