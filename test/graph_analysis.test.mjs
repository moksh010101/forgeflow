import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DirectedGraph } from '../src/graph/dag.mjs';
import {
  criticalPath,
  subgraph,
  detectDiamonds,
  validateGraph,
} from '../src/graph/algorithms.mjs';

describe('graph analysis', () => {
  it('computes weighted critical path', () => {
    const g = DirectedGraph.fromTasks({
      a: { duration: 2 },
      b: { deps: ['a'], duration: 10 },
      c: { deps: ['a'], duration: 3 },
      d: { deps: ['b', 'c'], duration: 4 },
    });
    const cp = criticalPath(g, (_, data) => data.duration);
    assert.deepEqual(cp.path, ['a', 'b', 'd']);
    assert.equal(cp.totalWeight, 16);
  });

  it('extracts dependency closure subgraph', () => {
    const g = DirectedGraph.fromTasks({
      a: {},
      b: { deps: ['a'] },
      c: { deps: ['b'] },
      unrelated: {},
    });
    const sub = subgraph(g, ['b'], { includeDeps: true });
    assert.deepEqual(sub.nodes().sort(), ['a', 'b']);

    const down = subgraph(g, ['b'], { includeDeps: false, includeDependents: true });
    assert.deepEqual(down.nodes().sort(), ['b', 'c']);
  });

  it('detects diamond patterns and validates graph summary', () => {
    const g = DirectedGraph.fromTasks({
      top: {},
      left: { deps: ['top'] },
      right: { deps: ['top'] },
      bottom: { deps: ['left', 'right'] },
    });
    assert.deepEqual(detectDiamonds(g), [
      { top: 'top', left: 'left', right: 'right', bottom: 'bottom' },
    ]);
    const summary = validateGraph(g);
    assert.equal(summary.valid, true);
    assert.equal(summary.depth, 3);
    assert.equal(summary.diamonds.length, 1);
  });
});
