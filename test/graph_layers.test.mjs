import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DirectedGraph } from '../src/graph/dag.mjs';
import {
  findCycle,
  executionLayers,
  transitiveDeps,
  transitiveDependents,
} from '../src/graph/algorithms.mjs';

describe('graph layers and traversal', () => {
  it('groups parallel execution layers accurately', () => {
    const g = DirectedGraph.fromTasks({
      install: {},
      lint: { deps: ['install'] },
      compile: { deps: ['install'] },
      unit: { deps: ['compile'] },
      e2e: { deps: ['compile', 'lint'] },
    });
    assert.deepEqual(executionLayers(g), [
      ['install'],
      ['compile', 'lint'],
      ['e2e', 'unit'],
    ]);
  });

  it('computes transitive deps and dependents', () => {
    const g = DirectedGraph.fromTasks({
      a: {},
      b: { deps: ['a'] },
      c: { deps: ['b'] },
      d: { deps: ['c'] },
    });
    assert.deepEqual(transitiveDeps(g, 'd'), ['a', 'b', 'c']);
    assert.deepEqual(transitiveDependents(g, 'a'), ['b', 'c', 'd']);
  });

  it('returns null when acyclic and traces exact cycle otherwise', () => {
    const dag = DirectedGraph.fromTasks({ a: {}, b: { deps: ['a'] } });
    assert.equal(findCycle(dag), null);

    const cyclic = DirectedGraph.fromTasks({
      root: {},
      x: { deps: ['root', 'z'] },
      y: { deps: ['x'] },
      z: { deps: ['y'] },
    });
    const cycle = findCycle(cyclic);
    assert.ok(cycle);
    assert.equal(cycle[0], cycle[cycle.length - 1]);
    assert.ok(cycle.includes('x') && cycle.includes('y') && cycle.includes('z'));
    assert.ok(!cycle.includes('root'));
  });
});
