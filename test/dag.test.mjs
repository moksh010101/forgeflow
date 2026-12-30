import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DirectedGraph } from '../src/graph/dag.mjs';
import { GraphError } from '../src/errors.mjs';

describe('DirectedGraph', () => {
  it('manages nodes, edges, degrees, roots, and leaves', () => {
    const g = new DirectedGraph();
    g.addNode('a', { cmd: 'echo a' });
    g.addNode('b', { cmd: 'echo b' });
    g.addNode('c', { cmd: 'echo c' });
    g.addEdge('a', 'b').addEdge('b', 'c');

    assert.equal(g.size, 3);
    assert.equal(g.edgeCount, 2);
    assert.equal(g.hasEdge('a', 'b'), true);
    assert.deepEqual(g.predecessors('b'), ['a']);
    assert.deepEqual(g.successors('b'), ['c']);
    assert.equal(g.inDegree('a'), 0);
    assert.equal(g.outDegree('c'), 0);
    assert.deepEqual(g.roots(), ['a']);
    assert.deepEqual(g.leaves(), ['c']);
  });

  it('clones independently and removes nodes with incident edges', () => {
    const g = DirectedGraph.fromTasks({
      lint: { deps: [] },
      build: { deps: ['lint'] },
      test: { deps: ['build'] },
    });
    const copy = g.clone();
    assert.equal(copy.removeNode('build'), true);
    assert.equal(copy.size, 2);
    assert.equal(copy.edgeCount, 0);
    assert.equal(g.size, 3);
    assert.equal(g.edgeCount, 2);
    assert.equal(g.toJSON().nodes.length, 3);
  });

  it('throws GraphError on duplicates, self-loops, and missing dependencies', () => {
    const g = new DirectedGraph();
    g.addNode('a');
    assert.throws(() => g.addNode('a'), GraphError);
    assert.throws(() => g.addEdge('a', 'a'), GraphError);
    assert.throws(() => g.addEdge('a', 'missing'), GraphError);
    assert.throws(() => DirectedGraph.fromTasks({ x: { deps: ['y'] } }), GraphError);
  });
});
