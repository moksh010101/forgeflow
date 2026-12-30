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

/**
 * Detect a cycle in the graph and return the exact closed path (e.g. ['a', 'b', 'a']),
 * or null if the graph is acyclic.
 * @param {import('./dag.mjs').DirectedGraph<any>} graph
 * @returns {string[] | null}
 */
export function findCycle(graph) {
  const nodes = graph.nodes().sort();
  /** @type {Map<string, number>} */
  const state = new Map(); // 0=unvisited, 1=visiting, 2=done
  /** @type {string[]} */
  const stack = [];

  /**
   * @param {string} node
   * @returns {string[] | null}
   */
  function dfs(node) {
    state.set(node, 1);
    stack.push(node);
    const nexts = graph.successors(node).sort();
    for (const next of nexts) {
      const st = state.get(next) ?? 0;
      if (st === 1) {
        const startIdx = stack.indexOf(next);
        return [...stack.slice(startIdx), next];
      }
      if (st === 0) {
        const found = dfs(next);
        if (found) return found;
      }
    }
    stack.pop();
    state.set(node, 2);
    return null;
  }

  for (const node of nodes) {
    if ((state.get(node) ?? 0) === 0) {
      const cycle = dfs(node);
      if (cycle) return cycle;
    }
  }
  return null;
}
