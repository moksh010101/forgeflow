import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DirectedGraph } from '../src/graph/dag.mjs';
import { topologicalSort, executionLayers, criticalPath } from '../src/graph/algorithms.mjs';

function makeSeededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

describe('graph invariants', () => {
  it('maintains topological and layer invariants on a 120-node random DAG', () => {
    const rand = makeSeededRandom(42);
    const g = new DirectedGraph();
    const count = 120;
    for (let i = 0; i < count; i += 1) {
      g.addNode(`t${String(i).padStart(3, '0')}`, { w: 1 + Math.floor(rand() * 5) });
    }
    for (let i = 0; i < count; i += 1) {
      for (let j = i + 1; j < count; j += 1) {
        if (rand() < 0.04) {
          g.addEdge(`t${String(i).padStart(3, '0')}`, `t${String(j).padStart(3, '0')}`);
        }
      }
    }

    const order = topologicalSort(g);
    assert.equal(order.length, count);
    const index = new Map(order.map((id, idx) => [id, idx]));
    for (const [from, to] of g.edges()) {
      assert.ok(index.get(from) < index.get(to), `${from} must precede ${to}`);
    }

    const layers = executionLayers(g);
    const layerIdx = new Map();
    layers.forEach((layer, li) => layer.forEach((id) => layerIdx.set(id, li)));
    assert.equal(layerIdx.size, count);
    for (const [from, to] of g.edges()) {
      assert.ok(layerIdx.get(from) < layerIdx.get(to));
    }

    const cp = criticalPath(g, (_, d) => d.w);
    assert.ok(cp.totalWeight >= 1);
    assert.ok(cp.path.length >= 1);
    for (let i = 0; i < cp.path.length - 1; i += 1) {
      assert.equal(g.hasEdge(cp.path[i], cp.path[i + 1]), true);
    }

    const clone = g.clone();
    assert.equal(clone.equalsTopology(g), true);
    clone.updateNode('t000', { extra: true });
    assert.equal(clone.getNode('t000').extra, true);
  });
});
