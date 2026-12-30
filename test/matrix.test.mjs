import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { expandMatrix, expandTaskMatrices } from '../src/config/matrix.mjs';

describe('matrix expansion', () => {
  it('expands cartesian axes with exclude and include rules', () => {
    const combos = expandMatrix({
      os: ['linux', 'macos'],
      node: [22, 24],
      exclude: [{ os: 'macos', node: 22 }],
      include: [
        { os: 'linux', node: 24, experimental: true },
        { os: 'windows', node: 24 },
      ],
    });
    assert.equal(combos.length, 4);
    assert.ok(combos.some((c) => c.os === 'linux' && c.node === 24 && c.experimental === true));
    assert.ok(combos.some((c) => c.os === 'windows' && c.node === 24));
    assert.ok(!combos.some((c) => c.os === 'macos' && c.node === 22));
  });

  it('clones matrix tasks, injects MATRIX_* env vars, and rewrites deps', () => {
    const expanded = expandTaskMatrices({
      test: {
        cmd: 'node --test',
        matrix: { os: ['linux', 'macos'], node: [24] },
      },
      release: {
        cmd: 'echo ship',
        deps: ['test'],
      },
    });
    assert.ok('test[linux-24]' in expanded);
    assert.ok('test[macos-24]' in expanded);
    assert.equal(expanded['test[linux-24]'].env.MATRIX_OS, 'linux');
    assert.deepEqual(expanded.release.deps, ['test[linux-24]', 'test[macos-24]']);
  });
});
