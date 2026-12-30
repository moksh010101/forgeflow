import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  atomicWriteJson,
  atomicWriteText,
  readJsonOr,
  fingerprintFile,
  matchGlob,
  globFiles,
  ensureDir,
  safeRemove,
  pathExists,
} from '../src/utils/fs.mjs';

describe('fs utils', () => {
  it('writes JSON and text atomically and reads with fallback', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ff-fs-'));
    try {
      const jsonFile = join(dir, 'nested', 'state.json');
      await atomicWriteJson(jsonFile, { ok: true, count: 3 });
      assert.deepEqual(await readJsonOr(jsonFile, null), { ok: true, count: 3 });
      assert.deepEqual(await readJsonOr(join(dir, 'missing.json'), { fallback: 1 }), { fallback: 1 });

      const textFile = join(dir, 'note.txt');
      await atomicWriteText(textFile, 'hello');
      assert.equal(readFileSync(textFile, 'utf8'), 'hello');
    } finally {
      await safeRemove(dir);
    }
  });

  it('fingerprints files with size, mtime, and optional SHA-256', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ff-fp-'));
    try {
      const file = join(dir, 'data.bin');
      writeFileSync(file, 'abcdef');
      const fp = await fingerprintFile(file, { includeHash: true });
      assert.ok(fp);
      assert.equal(fp.size, 6);
      assert.equal(fp.hash?.length, 64);
      assert.equal(await fingerprintFile(join(dir, 'none.bin')), null);
    } finally {
      await safeRemove(dir);
    }
  });

  it('matches globs recursively with exclusions', async () => {
    assert.equal(matchGlob('src/a/b.mjs', 'src/**/*.mjs'), true);
    assert.equal(matchGlob('src/a.mjs', 'src/**/*.mjs'), true);
    assert.equal(matchGlob('src/a.js', 'src/**/*.mjs'), false);
    assert.equal(matchGlob('test/x1.test.mjs', 'test/x[0-9].test.mjs'), true);

    const dir = mkdtempSync(join(tmpdir(), 'ff-glob-'));
    try {
      await ensureDir(join(dir, 'src/sub'));
      await ensureDir(join(dir, 'node_modules/pkg'));
      writeFileSync(join(dir, 'src/index.mjs'), '1');
      writeFileSync(join(dir, 'src/sub/helper.mjs'), '2');
      writeFileSync(join(dir, 'src/sub/ignore.test.mjs'), '3');
      writeFileSync(join(dir, 'node_modules/pkg/a.mjs'), '4');

      const matched = await globFiles(dir, ['src/**/*.mjs', '!**/*.test.mjs']);
      assert.deepEqual(matched, ['src/index.mjs', 'src/sub/helper.mjs']);
      assert.equal(await pathExists(dir), true);
    } finally {
      await safeRemove(dir);
    }
    assert.equal(await pathExists(dir), false);
  });
});
