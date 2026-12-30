import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  levenshtein,
  suggestClosestKey,
  validateWorkflow,
  assertValidWorkflow,
} from '../src/config/schema.mjs';
import { ValidationError } from '../src/errors.mjs';

describe('workflow schema validator', () => {
  it('computes Levenshtein distances and helpful suggestions', () => {
    assert.equal(levenshtein('comd', 'cmd'), 1);
    assert.equal(levenshtein('kit', 'kit'), 0);
    assert.equal(suggestClosestKey('timout', ['cmd', 'timeout', 'deps']), 'did you mean "timeout"?');
  });

  it('accepts valid workflow definitions', () => {
    const res = validateWorkflow({
      version: 1,
      name: 'ci',
      concurrency: 4,
      cache: { dir: '.cache', maxSizeBytes: 1024 },
      tasks: {
        lint: { cmd: 'echo lint', timeout: '10s' },
        build: { cmd: 'echo build', deps: ['lint'], retry: { attempts: 2, delay: '200ms' } },
      },
    });
    assert.equal(res.valid, true);
    assert.equal(res.issues.length, 0);
  });

  it('flags unknown keys, missing deps, and invalid durations with suggestions', () => {
    const res = validateWorkflow({
      version: 9,
      concurrecy: 2,
      tasks: {
        build: { comd: 'echo hi', deps: ['lnt'], timeout: 'bogus' },
      },
    });
    assert.equal(res.valid, false);
    assert.ok(res.issues.some((i) => i.suggestion?.includes('concurrency')));
    assert.ok(res.issues.some((i) => i.suggestion?.includes('cmd')));
    assert.ok(res.issues.some((i) => i.path === 'tasks.build.deps' && i.message.includes('lnt')));
    assert.throws(() => assertValidWorkflow({}), ValidationError);
  });
});
