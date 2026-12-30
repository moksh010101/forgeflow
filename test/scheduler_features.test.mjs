import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DirectedGraph } from '../src/graph/dag.mjs';
import { CacheStore } from '../src/cache/store.mjs';
import { Scheduler } from '../src/runner/scheduler.mjs';
import { safeRemove } from '../src/utils/fs.mjs';

describe('Scheduler caching, retries, hooks, and dry-run', () => {
  it('restores cached task results and invalidates when inputs change', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ff-scache-'));
    try {
      const input = join(dir, 'src.txt');
      writeFileSync(input, 'v1');
      const store = new CacheStore(join(dir, '.cache'));
      const g = DirectedGraph.fromTasks({
        build: { cmd: 'node -e "console.log(123)"', inputs: ['src.txt'] },
      });

      const s1 = new Scheduler({ cwd: dir, cacheStore: store, useCache: true });
      const first = await s1.run(g);
      assert.equal(first.counts.passed, 1);

      const plan = await s1.explain(g);
      assert.equal(plan.plan[0].action, 'cached');

      const second = await s1.run(g);
      assert.equal(second.counts.cached, 1);
      assert.match(second.results.build.stdout, /123/);

      writeFileSync(input, 'v2');
      const planAfter = await s1.explain(g);
      assert.equal(planAfter.plan[0].action, 'run');
      assert.equal(planAfter.plan[0].reason, 'cache miss');
    } finally {
      await safeRemove(dir);
    }
  });

  it('retries flaky tasks and fires lifecycle hooks', async () => {
    let attempts = 0;
    const events = [];
    const g = DirectedGraph.fromTasks({
      flaky: {
        retry: { attempts: 2, delay: '1ms' },
        run: async () => {
          attempts += 1;
          if (attempts < 2) throw new Error('transient');
          return 'recovered';
        },
      },
    });
    const scheduler = new Scheduler({
      hooks: {
        beforeRun: () => events.push('beforeRun'),
        beforeTask: (id) => events.push(`before:${id}`),
        afterTask: (id, r) => events.push(`after:${id}:${r.status}`),
        afterRun: () => events.push('afterRun'),
        finally: () => events.push('finally'),
      },
    });
    const summary = await scheduler.run(g);
    assert.equal(summary.ok, true);
    assert.equal(summary.results.flaky.attempts, 2);
    assert.deepEqual(events, ['beforeRun', 'before:flaky', 'after:flaky:passed', 'afterRun', 'finally']);
  });

  it('supports dry-run mode without invoking tasks', async () => {
    let called = false;
    const g = DirectedGraph.fromTasks({
      a: { run: async () => { called = true; } },
    });
    const summary = await new Scheduler({ dryRun: true }).run(g);
    assert.equal(called, false);
    assert.equal(summary.counts.dryRun, 1);
  });
});
