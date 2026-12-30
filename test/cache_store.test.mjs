import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CacheStore } from '../src/cache/store.mjs';
import { safeRemove } from '../src/utils/fs.mjs';

describe('CacheStore core', () => {
  it('stores, retrieves, tracks stats, and detects corruption', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ff-cache-'));
    try {
      const store = new CacheStore(dir);
      assert.equal(await store.get('missing'), null);
      await store.set('task-a', { stdout: 'hello', exitCode: 0 }, { task: 'build' });
      assert.equal(await store.has('task-a'), true);

      const hit = await store.get('task-a');
      assert.deepEqual(hit?.value, { stdout: 'hello', exitCode: 0 });
      assert.equal(hit?.meta.task, 'build');

      const st = await store.stats();
      assert.equal(st.entries, 1);
      assert.equal(st.hits, 1);
      assert.equal(st.misses, 1);
      assert.equal(st.hitRate, 0.5);

      // Tamper with stored artifact
      writeFileSync(store.entryPath('task-a'), '{"tampered":true}');
      const verified = await store.verify();
      assert.deepEqual(verified.corrupt, ['task-a']);
      assert.equal(await store.has('task-a'), false);

      await store.clear();
      assert.equal((await store.stats()).entries, 0);
    } finally {
      await safeRemove(dir);
    }
  });
});
