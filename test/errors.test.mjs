import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ForgeFlowError,
  ConfigError,
  GraphError,
  CycleError,
  ValidationError,
  ExecutionError,
  TimeoutError,
  CacheError,
  formatError,
} from '../src/errors.mjs';

describe('errors', () => {
  it('constructs base ForgeFlowError with code, context, suggestion, and JSON', () => {
    const cause = new Error('root boom');
    const err = new ForgeFlowError('top fail', {
      code: 'CUSTOM',
      context: { a: 1 },
      suggestion: 'try again',
      cause,
    });
    assert.equal(err.name, 'ForgeFlowError');
    assert.equal(err.code, 'CUSTOM');
    assert.deepEqual(err.context, { a: 1 });
    assert.equal(err.suggestion, 'try again');
    assert.equal(err.cause, cause);

    const json = err.toJSON();
    assert.equal(json.code, 'CUSTOM');
    assert.deepEqual(json.context, { a: 1 });
    assert.equal(json.suggestion, 'try again');
    assert.deepEqual(json.cause, { name: 'Error', message: 'root boom' });
  });

  it('builds CycleError with trace and GraphError inheritance', () => {
    const err = new CycleError(['a', 'b', 'c', 'a']);
    assert.ok(err instanceof GraphError);
    assert.ok(err instanceof ForgeFlowError);
    assert.equal(err.code, 'CYCLE_ERROR');
    assert.match(err.message, /a -> b -> c -> a/);
    assert.deepEqual(err.cycle, ['a', 'b', 'c', 'a']);
  });

  it('captures metadata on ConfigError, ExecutionError, TimeoutError, and CacheError', () => {
    const cfg = new ConfigError('bad syntax', { file: 'flow.toml', line: 3, column: 7 });
    assert.equal(cfg.file, 'flow.toml');
    assert.equal(cfg.line, 3);
    assert.equal(cfg.column, 7);

    const exec = new ExecutionError('task failed', { taskId: 'build', exitCode: 2, stderr: 'err' });
    assert.equal(exec.taskId, 'build');
    assert.equal(exec.exitCode, 2);
    assert.equal(exec.stderr, 'err');

    const timeout = new TimeoutError('timed out', { taskId: 'test', timeoutMs: 1500 });
    assert.ok(timeout instanceof ExecutionError);
    assert.equal(timeout.code, 'TIMEOUT_ERROR');
    assert.equal(timeout.timeoutMs, 1500);

    const cache = new CacheError('miss corrupt');
    assert.equal(cache.code, 'CACHE_ERROR');
  });

  it('formats validation issues, suggestions, and cause chains', () => {
    const inner = new Error('disk full');
    const val = new ValidationError('invalid workflow', {
      issues: [{ path: 'tasks.build.comd', message: 'unknown key', suggestion: 'did you mean "cmd"?' }],
      cause: inner,
    });
    const text = formatError(val);
    assert.match(text, /\[VALIDATION_ERROR\]/);
    assert.match(text, /tasks\.build\.comd/);
    assert.match(text, /did you mean "cmd"\?/);
    assert.match(text, /Caused by: Error: disk full/);
    assert.equal(formatError('plain'), 'Error: plain');
  });
});
