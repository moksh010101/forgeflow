import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  interpolateString,
  interpolateDeep,
  findInterpolationCycle,
} from '../src/config/interpolate.mjs';
import { ConfigError } from '../src/errors.mjs';

describe('template interpolation', () => {
  it('resolves env, vars, task outputs, matrix values, and escapes', () => {
    const ctx = {
      env: { MODE: 'release' },
      vars: { dir: 'dist', nested: { tag: 'v1' } },
      tasks: { build: { output: 'app.js' } },
      matrix: { os: 'linux' },
    };
    const out = interpolateString(
      '\\${LITERAL} ${env.MODE}/${vars.dir}/${vars.nested.tag}/${task.build.output}/${matrix.os}',
      ctx,
    );
    assert.equal(out, '${LITERAL} release/dist/v1/app.js/linux');
  });

  it('supports default fallbacks and strict mode', () => {
    assert.equal(interpolateString('${env.MISSING:-fallback}', { env: {} }), 'fallback');
    assert.equal(
      interpolateString('${env.MISSING:-${vars.def}}', { env: {}, vars: { def: 'nested-ok' } }),
      'nested-ok',
    );
    assert.throws(() => interpolateString('${env.MISSING}', { env: {} }, { strict: true }), ConfigError);
  });

  it('interpolates deep structures and detects cyclic variable references', () => {
    const res = interpolateDeep({ arr: ['${vars.a}'], obj: { k: '${vars.a}' } }, { vars: { a: 'ok' } });
    assert.deepEqual(res, { arr: ['ok'], obj: { k: 'ok' } });
    assert.deepEqual(findInterpolationCycle({ a: '${vars.b}', b: '${vars.a}' }), ['a', 'b', 'a']);
    assert.throws(
      () => interpolateString('${vars.a}', { vars: { a: '${vars.b}', b: '${vars.a}' } }),
      ConfigError,
    );
  });
});
