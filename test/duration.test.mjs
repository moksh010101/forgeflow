import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseDuration,
  formatDuration,
  tryParseDuration,
  formatElapsed,
} from '../src/utils/duration.mjs';
import { ValidationError } from '../src/errors.mjs';

describe('duration utils', () => {
  it('parses single, compound, fractional, and numeric durations', () => {
    assert.equal(parseDuration(250), 250);
    assert.equal(parseDuration('500ms'), 500);
    assert.equal(parseDuration('2s'), 2000);
    assert.equal(parseDuration('1.5s'), 1500);
    assert.equal(parseDuration('1m30s'), 90_000);
    assert.equal(parseDuration('2h 5m 10s'), 7_510_000);
    assert.equal(parseDuration('1d'), 86_400_000);
  });

  it('rejects invalid duration strings and negative numbers', () => {
    assert.throws(() => parseDuration(''), ValidationError);
    assert.throws(() => parseDuration('abc'), ValidationError);
    assert.throws(() => parseDuration('10x'), ValidationError);
    assert.throws(() => parseDuration(-5), ValidationError);
    assert.equal(tryParseDuration('bad'), null);
    assert.equal(tryParseDuration('3s'), 3000);
  });

  it('formats durations in compact, verbose, and elapsed forms', () => {
    assert.equal(formatDuration(450), '450ms');
    assert.equal(formatDuration(90_000), '1m30s');
    assert.equal(formatDuration(90_000, { verbose: true }), '1 minute, 30 seconds');
    assert.equal(formatDuration(3_661_000, { maxUnits: 3 }), '1h1m1s');
    assert.equal(formatElapsed(80), '80ms');
    assert.equal(formatElapsed(1234), '1.23s');
    assert.equal(formatElapsed(12_340), '12.3s');
  });
});
