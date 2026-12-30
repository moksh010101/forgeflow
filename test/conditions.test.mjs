import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { evaluateCondition } from '../src/runner/conditions.mjs';
import { safeRemove } from '../src/utils/fs.mjs';
import { ConfigError } from '../src/errors.mjs';

describe('conditions evaluator', () => {
  it('evaluates boolean logic, operator precedence, and dot-path lookups', () => {
    const ctx = {
      env: { CI: 'true', NODE_ENV: 'production' },
      dryRun: false,
      nodeVersion: 24,
      matrix: { os: 'linux' },
    };
    assert.equal(evaluateCondition("env.CI == 'true' && !dryRun", ctx), true);
    assert.equal(evaluateCondition('false || true && true', ctx), true);
    assert.equal(evaluateCondition("!(env.NODE_ENV != 'production')", ctx), true);
    assert.equal(evaluateCondition('nodeVersion >= 22 && nodeVersion < 26', ctx), true);
    assert.equal(evaluateCondition("matrix.os in ['linux', 'macos']", ctx), true);
    assert.equal(evaluateCondition("matrix.os in ['windows']", ctx), false);
    assert.equal(evaluateCondition(undefined, ctx), true);
    assert.equal(evaluateCondition(false, ctx), false);
  });

  it('supports built-in helper functions and rejects unknown calls', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ff-cond-'));
    try {
      writeFileSync(join(dir, 'lock.txt'), 'ok');
      const ctx = { tag: 'release-v1.0', items: ['a', 'b'], blank: '' };
      assert.equal(evaluateCondition("exists('lock.txt')", ctx, { cwd: dir }), true);
      assert.equal(evaluateCondition("exists('missing.txt')", ctx, { cwd: dir }), false);
      assert.equal(evaluateCondition("startsWith(tag, 'release-') && endsWith(tag, '.0')", ctx), true);
      assert.equal(evaluateCondition("contains(items, 'b') && empty(blank)", ctx), true);
      assert.throws(() => evaluateCondition('unknownFn(1)', ctx), ConfigError);
    } finally {
      await safeRemove(dir);
    }
  });
});
