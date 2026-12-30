import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeRetryConfig,
  computeBaseDelay,
  computeRetryDelay,
  isRetryable,
  executeWithRetry,
} from '../src/runner/retry.mjs';

describe('retry strategies', () => {
  it('computes fixed, linear, exponential, and capped jitter delays', () => {
    const exp = normalizeRetryConfig({ attempts: 4, strategy: 'exponential', delay: '100ms', maxDelay: '350ms', jitter: 0.2 });
    assert.equal(computeBaseDelay(1, exp), 100);
    assert.equal(computeBaseDelay(2, exp), 200);
    assert.equal(computeBaseDelay(3, exp), 350);

    assert.equal(computeBaseDelay(3, { strategy: 'fixed', delayMs: 50, maxDelayMs: 500 }), 50);
    assert.equal(computeBaseDelay(3, { strategy: 'linear', delayMs: 50, maxDelayMs: 500 }), 150);

    const low = computeRetryDelay(2, exp, () => 0);
    const high = computeRetryDelay(2, exp, () => 1);
    assert.equal(low, 160);
    assert.equal(high, 240);
  });

  it('filters retries by exit code and executes with attempt metadata', async () => {
    const cfg = normalizeRetryConfig({ attempts: 2, delay: '1ms', retryOnExitCodes: [75] });
    assert.equal(isRetryable({ exitCode: 75 }, 1, cfg), true);
    assert.equal(isRetryable({ exitCode: 1 }, 1, cfg), false);

    let calls = 0;
    const retries = [];
    const res = await executeWithRetry(
      async (attempt) => {
        calls += 1;
        return { exitCode: attempt < 3 ? 75 : 0 };
      },
      { attempts: 3, delay: '1ms', retryOnExitCodes: [75] },
      {
        shouldRetryResult: (r) => r.exitCode !== 0,
        onRetry: (info) => retries.push(info.nextAttempt),
      },
    );
    assert.equal(calls, 3);
    assert.equal(res.attempts, 3);
    assert.deepEqual(retries, [2, 3]);
    assert.equal(res.value.exitCode, 0);
  });
});
