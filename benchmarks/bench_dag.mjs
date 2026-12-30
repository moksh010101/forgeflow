import { performance } from 'node:perf_hooks';
import { DirectedGraph } from '../src/graph/dag.mjs';
import { topologicalSort, executionLayers, criticalPath } from '../src/graph/algorithms.mjs';

const LAYERS = 20;
const WIDTH = 50;
const g = new DirectedGraph();

for (let l = 0; l < LAYERS; l += 1) {
  for (let w = 0; w < WIDTH; w += 1) {
    const id = `L${l}_T${w}`;
    g.addNode(id, { weight: (w % 7) + 1 });
    if (l > 0) {
      g.addEdge(`L${l - 1}_T${w}`, id);
      g.addEdge(`L${l - 1}_T${(w + 1) % WIDTH}`, id);
    }
  }
}

const t0 = performance.now();
const order = topologicalSort(g);
const t1 = performance.now();
const layers = executionLayers(g);
const t2 = performance.now();
const cp = criticalPath(g, (id) => g.getNode(id).weight);
const t3 = performance.now();

console.log(`Nodes: ${g.size}, Edges: ${g.edgeCount}`);
console.log(`topologicalSort: ${(t1 - t0).toFixed(2)}ms (${order.length} nodes)`);
console.log(`executionLayers: ${(t2 - t1).toFixed(2)}ms (${layers.length} layers)`);
console.log(`criticalPath:    ${(t3 - t2).toFixed(2)}ms (weight ${cp.durationMs})`);
