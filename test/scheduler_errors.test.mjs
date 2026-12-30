import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DirectedGraph } from '../src/graph/dag.mjs';
import { Scheduler } from '../src/runner/scheduler.mjs';

describe('Scheduler failure propagation', () => {
  it('aborts remaining tasks in fail-fast mode', async () => {
    const g = DirectedGraph.fromTasks({
      boom: { run: async () => { throw new Error('boom'); } },
      after: { deps: ['boom'], run: async () => 'never' },
    });
    const summary = await new Scheduler({ failFast: true, concurrency: 1 }).run(g);
    assert.equal(summary.ok, false);
    assert.equal(summary.counts.failed, 1);
    assert.equal(summary.counts.skipped, 1);
    assert.equal(summary.results.after.status, 'skipped');
  });

  it('runs independent branches in keep-going mode while skipping failed dependents', async () => {
    const g = DirectedGraph.fromTasks({
      bad: { run: async () => { throw new Error('fail'); } },
      badChild: { deps: ['bad'], run: async () => 'skip' },
      good: { run: async () => 'ok' },
    });
    const summary = await new Scheduler({ failFast: false, concurrency: 2 }).run(g);
    assert.equal(summary.ok, false);
    assert.equal(summary.results.bad.status, 'failed');
    assert.equal(summary.results.badChild.status, 'skipped');
    assert.equal(summary.results.good.status, 'passed');
  });

  it('skips tasks whose condition evaluates to false', async () => {
    const g = DirectedGraph.fromTasks({
      opt: { if: "env.ENABLE_OPT == 'yes'", run: async () => 1 },
      always: { deps: ['opt'], run: async () => 2 },
    });
    const summary = await new Scheduler({ env: { ENABLE_OPT: 'no' } }).run(g);
    assert.equal(summary.ok, true);
    assert.equal(summary.results.opt.status, 'skipped');
    assert.equal(summary.results.always.status, 'passed');
  });
});
