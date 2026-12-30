import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DirectedGraph } from '../src/graph/dag.mjs';
import { Scheduler } from '../src/runner/scheduler.mjs';

describe('Scheduler parallel execution', () => {
  it('respects concurrency limit while running independent layers in parallel', async () => {
    let active = 0;
    let peak = 0;
    const makeTask = (ms) => ({
      run: async () => {
        active += 1;
        peak = Math.max(peak, active);
        await new Promise((r) => setTimeout(r, ms));
        active -= 1;
        return ms;
      },
    });
    const g = DirectedGraph.fromTasks({
      a: makeTask(40),
      b: makeTask(40),
      c: makeTask(40),
      d: makeTask(40),
      final: { deps: ['a', 'b', 'c', 'd'], run: async () => 'done' },
    });

    const scheduler = new Scheduler({ concurrency: 2 });
    const summary = await scheduler.run(g);
    assert.equal(summary.ok, true);
    assert.equal(summary.counts.passed, 5);
    assert.equal(peak, 2);
    assert.equal(summary.maxParallelObserved, 2);
    assert.equal(summary.results.final.output, 'done');
  });

  it('supports target subgraph filtering', async () => {
    const g = DirectedGraph.fromTasks({
      a: { run: async () => 1 },
      b: { deps: ['a'], run: async () => 2 },
      unrelated: { run: async () => 3 },
    });
    const scheduler = new Scheduler();
    const summary = await scheduler.run(g, { targets: ['b'] });
    assert.deepEqual(summary.order, ['a', 'b']);
    assert.equal(summary.counts.total, 2);
  });
});
