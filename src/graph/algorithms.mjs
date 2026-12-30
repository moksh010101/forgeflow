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
  /** @type {Map<string, string[]>} */
  const adjacency = new Map();
  /** @type {string[]} */
  const ready = [];

  for (const id of nodes) {
    const deg = graph.inDegree(id);
    inDegree.set(id, deg);
    adjacency.set(id, graph.successors(id));
    if (deg === 0) ready.push(id);
  }

  /** @type {string[]} */
  const order = [];
  while (ready.length > 0) {
    ready.sort();
    const current = /** @type {string} */ (ready.shift());
    order.push(current);
    const nexts = adjacency.get(current) ?? [];
    for (const next of nexts) {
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

/**
 * Partition DAG nodes into parallel execution layers.
 * Every node in layer i only depends on nodes in layers < i.
 * @param {import('./dag.mjs').DirectedGraph<any>} graph
 * @returns {string[][]}
 */
export function executionLayers(graph) {
  const nodes = graph.nodes().sort();
  /** @type {Map<string, number>} */
  const inDegree = new Map();
  /** @type {Map<string, string[]>} */
  const adjacency = new Map();
  /** @type {string[]} */
  let current = [];

  for (const id of nodes) {
    const deg = graph.inDegree(id);
    inDegree.set(id, deg);
    adjacency.set(id, graph.successors(id));
    if (deg === 0) current.push(id);
  }

  /** @type {string[][]} */
  const layers = [];
  let visited = 0;

  while (current.length > 0) {
    current.sort();
    layers.push(current);
    visited += current.length;
    /** @type {string[]} */
    const nextLayer = [];
    for (const node of current) {
      const nexts = adjacency.get(node) ?? [];
      for (const next of nexts) {
        const rem = (inDegree.get(next) ?? 0) - 1;
        inDegree.set(next, rem);
        if (rem === 0) nextLayer.push(next);
      }
    }
    current = nextLayer;
  }

  if (visited !== nodes.length) {
    const cycle = findCycle(graph);
    throw new CycleError(cycle ?? []);
  }
  return layers;
}

/**
 * Return all transitive upstream dependencies of a node (excluding the node itself).
 * @param {import('./dag.mjs').DirectedGraph<any>} graph
 * @param {string} id
 * @returns {string[]}
 */
export function transitiveDeps(graph, id) {
  /** @type {Set<string>} */
  const visited = new Set();
  const stack = [...graph.predecessors(id)];
  while (stack.length > 0) {
    const current = /** @type {string} */ (stack.pop());
    if (visited.has(current) || current === id) continue;
    visited.add(current);
    for (const prev of graph.predecessors(current)) {
      if (!visited.has(prev)) stack.push(prev);
    }
  }
  return [...visited].sort();
}

/**
 * Return all transitive downstream dependents of a node (excluding the node itself).
 * @param {import('./dag.mjs').DirectedGraph<any>} graph
 * @param {string} id
 * @returns {string[]}
 */
export function transitiveDependents(graph, id) {
  /** @type {Set<string>} */
  const visited = new Set();
  const stack = [...graph.successors(id)];
  while (stack.length > 0) {
    const current = /** @type {string} */ (stack.pop());
    if (visited.has(current) || current === id) continue;
    visited.add(current);
    for (const next of graph.successors(current)) {
      if (!visited.has(next)) stack.push(next);
    }
  }
  return [...visited].sort();
}

/**
 * Extract a subgraph containing the given target nodes and optionally their
 * transitive dependencies or dependents.
 * @template T
 * @param {import('./dag.mjs').DirectedGraph<T>} graph
 * @param {string[]} targets
 * @param {{ includeDeps?: boolean, includeDependents?: boolean }} [options]
 * @returns {import('./dag.mjs').DirectedGraph<T>}
 */
export function subgraph(graph, targets, options = {}) {
  const includeDeps = options.includeDeps ?? true;
  const includeDependents = options.includeDependents ?? false;
  /** @type {Set<string>} */
  const keep = new Set();

  for (const target of targets) {
    if (!graph.hasNode(target)) continue;
    keep.add(target);
    if (includeDeps) {
      for (const dep of transitiveDeps(graph, target)) keep.add(dep);
    }
    if (includeDependents) {
      for (const dep of transitiveDependents(graph, target)) keep.add(dep);
    }
  }

  const result = graph.clone();
  for (const id of result.nodes()) {
    if (!keep.has(id)) {
      result.removeNode(id);
    }
  }
  return result;
}

/**
 * Compute the longest weighted path (critical path) across a DAG.
 * @param {import('./dag.mjs').DirectedGraph<any>} graph
 * @param {(id: string, data: any) => number} [weightFn]
 * @returns {{ path: string[], totalWeight: number, weights: Record<string, number> }}
 */
export function criticalPath(graph, weightFn = () => 1) {
  const order = topologicalSort(graph);
  if (order.length === 0) {
    return { path: [], totalWeight: 0, weights: {} };
  }

  /** @type {Record<string, number>} */
  const weights = {};
  /** @type {Map<string, number>} */
  const dist = new Map();
  /** @type {Map<string, string | null>} */
  const prev = new Map();

  for (const id of order) {
    const w = Math.max(0, Number(weightFn(id, graph.getNode(id)) ?? 0));
    weights[id] = w;
    let bestDist = w;
    /** @type {string | null} */
    let bestPrev = null;
    for (const p of graph.predecessors(id)) {
      const candidate = (dist.get(p) ?? 0) + w;
      if (candidate > bestDist) {
        bestDist = candidate;
        bestPrev = p;
      }
    }
    dist.set(id, bestDist);
    prev.set(id, bestPrev);
  }

  let endNode = order[0];
  let maxDist = dist.get(endNode) ?? 0;
  for (const id of order) {
    const d = dist.get(id) ?? 0;
    if (d > maxDist || (d === maxDist && id.localeCompare(endNode) < 0)) {
      maxDist = d;
      endNode = id;
    }
  }

  /** @type {string[]} */
  const path = [];
  /** @type {string | null | undefined} */
  let cursor = endNode;
  while (cursor) {
    path.push(cursor);
    cursor = prev.get(cursor);
  }
  path.reverse();
  return { path, totalWeight: maxDist, weights };
}

/**
 * Detect diamond dependency patterns (a -> b, a -> c, b -> d, c -> d with b !== c).
 * @param {import('./dag.mjs').DirectedGraph<any>} graph
 * @returns {Array<{ top: string, left: string, right: string, bottom: string }>}
 */
export function detectDiamonds(graph) {
  /** @type {Array<{ top: string, left: string, right: string, bottom: string }>} */
  const diamonds = [];
  const nodes = graph.nodes().sort();

  for (const top of nodes) {
    const children = graph.successors(top).sort();
    if (children.length < 2) continue;
    for (let i = 0; i < children.length; i += 1) {
      for (let j = i + 1; j < children.length; j += 1) {
        const left = children[i];
        const right = children[j];
        const leftNext = new Set(graph.successors(left));
        const rightNext = graph.successors(right).sort();
        for (const bottom of rightNext) {
          if (leftNext.has(bottom)) {
            diamonds.push({ top, left, right, bottom });
          }
        }
      }
    }
  }
  return diamonds;
}

/**
 * Inspect a graph and return structural diagnostics.
 * @param {import('./dag.mjs').DirectedGraph<any>} graph
 * @returns {{
 *   valid: boolean,
 *   nodeCount: number,
 *   edgeCount: number,
 *   roots: string[],
 *   leaves: string[],
 *   depth: number,
 *   cycle: string[] | null,
 *   diamonds: Array<{ top: string, left: string, right: string, bottom: string }>
 * }}
 */
export function validateGraph(graph) {
  const cycle = findCycle(graph);
  const layers = cycle ? [] : executionLayers(graph);
  return {
    valid: cycle === null,
    nodeCount: graph.size,
    edgeCount: graph.edgeCount,
    roots: graph.roots(),
    leaves: graph.leaves(),
    depth: layers.length,
    cycle,
    diamonds: cycle ? [] : detectDiamonds(graph),
  };
}
