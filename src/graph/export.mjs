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

/**
 * Render a DAG as Graphviz DOT markup.
 * @param {import('./dag.mjs').DirectedGraph<any>} graph
 * @param {{ name?: string, rankdir?: 'LR' | 'TB', status?: Record<string, string> }} [options]
 * @returns {string}
 */
export function exportDot(graph, options = {}) {
  const name = options.name ?? 'forgeflow';
  const rankdir = options.rankdir ?? 'LR';
  const status = options.status ?? {};
  const colors = {
    passed: '#22c55e',
    cached: '#06b6d4',
    failed: '#ef4444',
    skipped: '#94a3b8',
    running: '#eab308',
  };

  const lines = [
    `digraph "${escapeDot(name)}" {`,
    `  rankdir=${rankdir};`,
    '  node [shape=box, style=rounded, fontname="monospace"];',
  ];

  for (const id of graph.nodes().sort()) {
    const st = status[id];
    const fill = st && st in colors ? `, style="rounded,filled", fillcolor="${colors[st]}"` : '';
    lines.push(`  "${escapeDot(id)}" [label="${escapeDot(id)}"${fill}];`);
  }

  for (const [from, to] of graph.edges().sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]))) {
    lines.push(`  "${escapeDot(from)}" -> "${escapeDot(to)}";`);
  }

  lines.push('}');
  return lines.join('\n');
}

/** @param {string} str */
function escapeDot(str) {
  return str.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

/**
 * Render a DAG as a Mermaid flowchart diagram.
 * @param {import('./dag.mjs').DirectedGraph<any>} graph
 * @param {{ direction?: 'LR' | 'TD' | 'TB', status?: Record<string, string> }} [options]
 * @returns {string}
 */
export function exportMermaid(graph, options = {}) {
  const direction = options.direction ?? 'LR';
  const status = options.status ?? {};
  const lines = [`flowchart ${direction}`];

  /** @param {string} id */
  const safeId = (id) => `n_${id.replace(/[^a-zA-Z0-9_]/g, '_')}`;

  for (const id of graph.nodes().sort()) {
    const key = safeId(id);
    const label = status[id] ? `${id} (${status[id]})` : id;
    lines.push(`  ${key}["${label.replace(/"/g, '&quot;')}"]`);
  }

  for (const [from, to] of graph.edges().sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]))) {
    lines.push(`  ${safeId(from)} --> ${safeId(to)}`);
  }

  return lines.join('\n');
}

/**
 * Export a DAG as JSON including adjacency info and execution layers.
 * @param {import('./dag.mjs').DirectedGraph<any>} graph
 * @param {{ indent?: number }} [options]
 * @returns {string}
 */
export function exportJson(graph, options = {}) {
  const base = graph.toJSON();
  const payload = {
    nodes: base.nodes.map((n) => ({ id: n.id, deps: n.deps })),
    edges: base.edges,
    layers: executionLayers(graph),
    roots: graph.roots(),
    leaves: graph.leaves(),
  };
  return JSON.stringify(payload, null, options.indent ?? 2);
}

/**
 * Dispatch graph serialization by format name.
 * @param {import('./dag.mjs').DirectedGraph<any>} graph
 * @param {'tree' | 'dot' | 'mermaid' | 'json'} [format='tree']
 * @param {Record<string, any>} [options]
 * @returns {string}
 */
export function formatGraph(graph, format = 'tree', options = {}) {
  switch (format) {
    case 'tree':
      return exportAsciiTree(graph, options);
    case 'dot':
      return exportDot(graph, options);
    case 'mermaid':
      return exportMermaid(graph, options);
    case 'json':
      return exportJson(graph, options);
    default:
      throw new Error(`Unsupported graph export format: "${format}". Expected tree, dot, mermaid, or json.`);
  }
}
