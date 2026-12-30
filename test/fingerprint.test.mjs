import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  computeTaskFingerprint,
  explainFingerprintDiff,
  isTaskUpToDate,
} from '../src/cache/fingerprint.mjs';
import { CacheStore } from '../src/cache/store.mjs';
import { safeRemove } from '../src/utils/fs.mjs';

describe('task fingerprinting', () => {
  it('changes fingerprint on input, command, or env edits and explains diffs', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ff-fpt-'));
    try {
      const src = join(dir, 'index.mjs');
      writeFileSync(src, 'export const v = 1;\n');
      const task = { cmd: 'echo build', inputs: ['*.mjs'], env: { MODE: 'dev' } };

      const fp1 = await computeTaskFingerprint(task, { cwd: dir });
      const fp2 = await computeTaskFingerprint(task, { cwd: dir });
      assert.equal(fp1.key, fp2.key);
      assert.deepEqual(explainFingerprintDiff(fp1, fp2), []);

      writeFileSync(src, 'export const v = 2;\n');
      const fp3 = await computeTaskFingerprint(task, { cwd: dir });
      assert.notEqual(fp1.key, fp3.key);
      assert.deepEqual(explainFingerprintDiff(fp1, fp3), ['inputs changed']);

      const fp4 = await computeTaskFingerprint(
        { ...task, cmd: 'echo rebuild', env: { MODE: 'prod' } },
        { cwd: dir },
      );
      const diff = explainFingerprintDiff(fp3, fp4);
      assert.ok(diff.includes('cmd changed'));
      assert.ok(diff.includes('env changed'));
    } finally {
      await safeRemove(dir);
    }
  });

  it('detects up-to-date status and missing outputs', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ff-utd-'));
    try {
      writeFileSync(join(dir, 'in.txt'), 'data');
      const store = new CacheStore(join(dir, '.cache'));
      const task = { cmd: 'cp in.txt out.txt', inputs: ['in.txt'], outputs: ['out.txt'] };

      const before = await isTaskUpToDate(store, 'copy', task, { cwd: dir });
      assert.equal(before.upToDate, false);

      await store.set(before.key, { stdout: '' }, { fingerprint: before.fingerprint });
      const missingOut = await isTaskUpToDate(store, 'copy', task, { cwd: dir });
      assert.equal(missingOut.upToDate, false);
      assert.match(missingOut.reasons[0], /missing outputs/);

      writeFileSync(join(dir, 'out.txt'), 'data');
      const ready = await isTaskUpToDate(store, 'copy', task, { cwd: dir });
      assert.equal(ready.upToDate, true);
    } finally {
      await safeRemove(dir);
    }
  });
});
