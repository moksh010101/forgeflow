import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  hashString,
  hashBuffer,
  shortHash,
  canonicalizeJson,
  hashJson,
  hashFile,
  hashEnvSubset,
  hashComposite,
} from '../src/utils/hash.mjs';

describe('hash utils', () => {
  it('computes consistent SHA-256 digests for strings and buffers', () => {
    const s = hashString('forgeflow');
    const b = hashBuffer(Buffer.from('forgeflow', 'utf8'));
    assert.equal(s, b);
    assert.equal(s.length, 64);
    assert.equal(shortHash(s, 8), s.slice(0, 8));
  });

  it('produces identical canonical JSON hashes regardless of key order', () => {
    const a = { z: 1, a: { y: 2, x: [3, 4] } };
    const b = { a: { x: [3, 4], y: 2 }, z: 1 };
    assert.equal(canonicalizeJson(a), canonicalizeJson(b));
    assert.equal(hashJson(a), hashJson(b));
    assert.equal(canonicalizeJson({ a: undefined, b: 1 }), '{"b":1}');
  });

  it('hashes files via streaming and matches hashString', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ff-hash-'));
    try {
      const file = join(dir, 'sample.txt');
      writeFileSync(file, 'hello streaming world\n');
      const digest = await hashFile(file);
      assert.equal(digest, hashString('hello streaming world\n'));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('hashes env subsets deterministically and separates composite boundaries', () => {
    const e1 = hashEnvSubset({ B: '2', A: '1', C: 'ignored' }, ['B', 'A']);
    const e2 = hashEnvSubset({ A: '1', B: '2', D: 'other' }, ['A', 'B', 'A']);
    assert.equal(e1, e2);

    const c1 = hashComposite([['a', 'bc'], ['d', 'e']]);
    const c2 = hashComposite([['a', 'b'], ['cd', 'e']]);
    assert.notEqual(c1, c2);
  });
});
