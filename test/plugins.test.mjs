import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  PluginRegistry,
  createTimingPlugin,
  createEnvGuardPlugin,
  createSummaryFilePlugin,
} from '../src/plugins/index.mjs';
import { Scheduler } from '../src/runner/scheduler.mjs';
import { DirectedGraph } from '../src/graph/dag.mjs';
import { ConfigError, ValidationError } from '../src/errors.mjs';

describe('plugins', () => {
  it('PluginRegistry registers, rejects duplicates, and unregisters', () => {
    const reg = new PluginRegistry();
    reg.register({ name: 'alpha' });
    assert.deepEqual(reg.list(), ['alpha']);
    assert.throws(() => reg.register({ name: 'alpha' }), ValidationError);
    assert.equal(reg.unregister('alpha'), true);
    assert.deepEqual(reg.list(), []);
  });

  it('timing plugin collects percentiles from scheduler runs', async () => {
    const timing = createTimingPlugin();
    const reg = new PluginRegistry().register(timing);
    const scheduler = new Scheduler({ concurrency: 2 });
    reg.applyTo(scheduler);
    const g = new DirectedGraph();
    g.addNode('a', { run: async () => 'ok' });
    g.addNode('b', { run: async () => 'ok' });
    g.addEdge('a', 'b');
    await scheduler.run(g);
    const stats = timing.getStats();
    assert.equal(stats.count, 2);
    assert.ok(stats.maxMs >= stats.p50Ms);
    timing.reset();
    assert.equal(timing.getStats().count, 0);
  });

  it('env-guard plugin throws ConfigError when required env is missing', async () => {
    const guard = createEnvGuardPlugin(['API_TOKEN'], { env: {} });
    const scheduler = new Scheduler();
    new PluginRegistry().register(guard).applyTo(scheduler);
    const g = new DirectedGraph();
    g.addNode('a', { run: async () => 'ok' });
    await assert.rejects(() => scheduler.run(g), ConfigError);
  });

  it('summary-file plugin writes atomic JSON report', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ff-plug-'));
    try {
      const outPath = join(dir, 'summary.json');
      const plug = createSummaryFilePlugin(outPath);
      const summary = {
        ok: true,
        durationMs: 42,
        speedup: 1.2,
        counts: { total: 1, passed: 1, cached: 0, failed: 0, skipped: 0, dryRun: 0 },
        criticalPath: { path: ['a'], durationMs: 42 },
        results: { a: { id: 'a', status: 'passed', durationMs: 42, attempts: 1 } },
      };
      await plug.writeSummary(summary);
      const data = JSON.parse(await readFile(outPath, 'utf8'));
      assert.equal(data.ok, true);
      assert.equal(data.tasks.a.status, 'passed');
      assert.equal(plug.getLastWrittenPath(), outPath);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
