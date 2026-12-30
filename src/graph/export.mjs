import { executionLayers } from './algorithms.mjs';

/**
 * Render a DAG as a Unicode ASCII dependency tree starting from roots.
 * @param {import('./dag.mjs').DirectedGraph<any>} graph
 * @param {{ status?: Record<string, string> }} [options]
 * @returns {string}
 */
export function exportAsciiTree(graph, options = {}) {
  const status = options.status ?? {};
  const roots = graph.roots();
  if (roots.length === 0 && graph.size === 0) {
    return '(empty graph)';
  }
  const lines = [];
  /** @type {Set<string>} */
  const expanded = new Set();

  /**
   * @param {string} id
   * @param {string} prefix
   * @param {boolean} isLast
   * @param {boolean} isRoot
   */
  function visit(id, prefix, isLast, isRoot) {
    const tag = status[id] ? ` [${status[id]}]` : '';
    const refNote = expanded.has(id) && graph.outDegree(id) > 0 ? ' (see above)' : '';
    const connector = isRoot ? '' : isLast ? '└── ' : '├── ';
    lines.push(`${prefix}${connector}${id}${tag}${refNote}`);
    if (expanded.has(id)) return;
    expanded.add(id);
    const children = graph.successors(id).sort();
    const nextPrefix = isRoot ? '' : `${prefix}${isLast ? '    ' : '│   '}`;
    children.forEach((child, idx) => {
      visit(child, nextPrefix, idx === children.length - 1, false);
    });
  }

  roots.forEach((root, idx) => {
    visit(root, '', idx === roots.length - 1, true);
  });
  return lines.join('\n');
}
