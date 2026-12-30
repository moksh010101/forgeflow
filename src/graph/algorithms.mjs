import { CycleError } from '../errors.mjs';

/**
 * Perform Kahn's topological sort with deterministic lexicographical tie-breaking.
 * @param {import('./dag.mjs').DirectedGraph<any>} graph
 * @returns {string[]}
 */
export function topologicalSort(graph) {
  const nodes = graph.nodes().sort();
  /** @type {Map<string, number>} */
  const inDegree = new Map();
  /** @type {string[]} */
  const ready = [];

  for (const id of nodes) {
    const deg = graph.inDegree(id);
    inDegree.set(id, deg);
    if (deg === 0) ready.push(id);
  }

  /** @type {string[]} */
  const order = [];
  while (ready.length > 0) {
    ready.sort();
    const current = /** @type {string} */ (ready.shift());
    order.push(current);
    for (const next of graph.successors(current)) {
      const remaining = (inDegree.get(next) ?? 0) - 1;
      inDegree.set(next, remaining);
      if (remaining === 0) ready.push(next);
    }
  }

  if (order.length !== nodes.length) {
    const cycle = findCycle(graph);
    throw new CycleError(cycle ?? nodes.filter((n) => !order.includes(n)));
  }
  return order;
}
