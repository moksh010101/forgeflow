import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  loadWorkflowFile,
  buildWorkflowGraph,
  CacheStore,
  Scheduler,
  TreeReporter,
} from '../src/index.mjs';

describe('integration pipeline', () => {
  it('loads config, builds DAG, executes, caches, and renders tree report', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ff-int-'));
    try {
      const cfgPath = join(dir, 'forgeflow.json');
      const inputPath = join(dir, 'src.txt');
      const outPath = join(dir, 'out.txt');
      await writeFile(inputPath, 'hello forgeflow', 'utf8');
      await writeFile(
        cfgPath,
        JSON.stringify({
          name: 'int-test',
          tasks: {
            prep: { cmd: `node -e "require('fs').writeFileSync('${outPath.replaceAll('\\', '\\\\')}', 'done')"`, inputs: ['src.txt'], outputs: ['out.txt'] },
            verify: { cmd: 'echo verified', deps: ['prep'] },
          },
        }),
        'utf8',
      );
      const workflow = await loadWorkflowFile(cfgPath);
      const graph = buildWorkflowGraph(workflow);
      const cache = new CacheStore(join(dir, '.cache'));
      await cache.init();

      const s1 = await new Scheduler({ cwd: dir, cacheStore: cache, useCache: true }).run(graph);
      assert.equal(s1.ok, true);
      assert.equal(s1.counts.passed, 2);

      const s2 = await new Scheduler({ cwd: dir, cacheStore: cache, useCache: true }).run(graph);
      assert.equal(s2.ok, true);
      assert.equal(s2.counts.cached, 1);

      const lines = [];
      new TreeReporter({ write: (l) => lines.push(l) }).report(s2);
      assert.ok(lines.some((l) => l.includes('prep')));
      assert.ok(lines.some((l) => l.includes('verify')));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
