import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  executeCommand,
  executeFunction,
  executeTask,
  tailOutput,
  capOutput,
  makeTaskResult,
} from '../src/runner/executor.mjs';
import { TimeoutError } from '../src/errors.mjs';

describe('task executor', () => {
  it('executes shell commands with env merging and streaming callbacks', async () => {
    const chunks = [];
    const res = await executeCommand('hello', 'node -e "console.log(process.env.FF_VAL)"', {
      env: { FF_VAL: 'hi-forgeflow' },
      onStdout: (c) => chunks.push(c),
    });
    assert.equal(res.status, 'passed');
    assert.equal(res.exitCode, 0);
    assert.match(res.stdout, /hi-forgeflow/);
    assert.ok(chunks.join('').includes('hi-forgeflow'));
  });

  it('executes JS function tasks and captures logs and return values', async () => {
    const res = await executeFunction('compute', async ({ log }) => {
      log('working');
      return { answer: 42 };
    });
    assert.equal(res.status, 'passed');
    assert.match(res.stdout, /working/);
    assert.deepEqual(res.output, { answer: 42 });
  });

  it('enforces timeouts and AbortController cancellation', async () => {
    const timed = await executeCommand('slow', 'node -e "setTimeout(() => {}, 5000)"', {
      timeoutMs: 80,
    });
    assert.equal(timed.status, 'failed');
    assert.equal(timed.timedOut, true);
    assert.ok(timed.error instanceof TimeoutError);

    const controller = new AbortController();
    setTimeout(() => controller.abort(), 50);
    const aborted = await executeCommand('cancel', 'node -e "setTimeout(() => {}, 5000)"', {
      signal: controller.signal,
    });
    assert.equal(aborted.status, 'failed');
    assert.equal(aborted.aborted, true);
  });

  it('handles command arrays, tailOutput, capOutput, and synthetic results', async () => {
    const res = await executeTask('multi', { cmd: ['node -e "console.log(1)"', 'node -e "console.log(2)"'] });
    assert.equal(res.status, 'passed');
    assert.match(res.stdout, /1\s+2/);
    assert.equal(tailOutput('a\nb\nc\nd', 2), 'c\nd');
    assert.match(capOutput('abcdefghij', 4), /ghij$/);
    assert.equal(makeTaskResult('x', 'skipped', { reason: 'guard' }).reason, 'guard');
  });
});
