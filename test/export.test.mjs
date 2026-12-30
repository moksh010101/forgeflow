import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DirectedGraph } from '../src/graph/dag.mjs';
import {
  exportAsciiTree,
  exportDot,
  exportMermaid,
  exportJson,
  formatGraph,
} from '../src/graph/export.mjs';

describe('graph exporters', () => {
  const sample = () =>
    DirectedGraph.fromTasks({
      install: {},
      build: { deps: ['install'] },
      test: { deps: ['build'] },
      lint: { deps: ['install'] },
    });

  it('renders ASCII tree with status tags', () => {
    const out = exportAsciiTree(sample(), { status: { install: 'cached' } });
    assert.match(out, /install \[cached\]/);
    assert.match(out, /├── build/);
    assert.match(out, /└── lint/);
  });

  it('renders Graphviz DOT and Mermaid diagrams', () => {
    const dot = exportDot(sample(), { name: 'ci', rankdir: 'TB', status: { build: 'passed' } });
    assert.match(dot, /digraph "ci"/);
    assert.match(dot, /rankdir=TB;/);
    assert.match(dot, /"install" -> "build";/);

    const mmd = exportMermaid(sample(), { direction: 'TD' });
    assert.match(mmd, /flowchart TD/);
    assert.match(mmd, /n_install --> n_build/);
  });

  it('renders JSON layers and dispatches via formatGraph', () => {
    const parsed = JSON.parse(exportJson(sample()));
    assert.equal(parsed.nodes.length, 4);
    assert.deepEqual(parsed.layers, [['install'], ['build', 'lint'], ['test']]);
    assert.equal(formatGraph(sample(), 'json'), exportJson(sample()));
    assert.throws(() => formatGraph(sample(), /** @type {any} */ ('xml')), /Unsupported/);
  });
});
