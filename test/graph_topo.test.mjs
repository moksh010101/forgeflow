import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DirectedGraph } from '../src/graph/dag.mjs';
import { topologicalSort } from '../src/graph/algorithms.mjs';
import { CycleError } from '../src/errors.mjs';

describe('topologicalSort', () => {
  it('returns deterministic lexicographical order for independent nodes', () => {
    const g = DirectedGraph.fromTasks({
      zebra: {},
      alpha: {},
      mid: {},
    });
    assert.deepEqual(topologicalSort(g), ['alpha', 'mid', 'zebra']);
  });

  it('respects all dependency edges', () => {
    const g = DirectedGraph.fromTasks({
      deploy: { deps: ['test', 'bundle'] },
      test: { deps: ['build'] },
      bundle: { deps: ['build'] },
      build: { deps: ['install'] },
      install: {},
    });
    const order = topologicalSort(g);
    assert.equal(order[0], 'install');
    assert.equal(order[1], 'build');
    assert.deepEqual(order.slice(2, 4), ['bundle', 'test']);
    assert.equal(order[4], 'deploy');
  });

  it('throws CycleError with cycle trace on cyclic graphs', () => {
    const g = DirectedGraph.fromTasks({
      a: { deps: ['c'] },
      b: { deps: ['a'] },
      c: { deps: ['b'] },
    });
    assert.throws(() => topologicalSort(g), (err) => {
      assert.ok(err instanceof CycleError);
      assert.equal(err.cycle[0], err.cycle[err.cycle.length - 1]);
      return true;
    });
  });
});
