# forgeflow

A zero-dependency Node.js (ESM) DAG workflow orchestrator and incremental build task runner.

## Features

- **DAG Graph Engine**: Kahn topological sort, exact cycle detection, parallel execution layers, transitive deps/dependents, subgraph extraction, critical path analysis, diamond detection, and ASCII/DOT/Mermaid/JSON export.
- **Flexible Config**: JSON and TOML-lite loaders, `${env.VAR}` / `${vars.key}` / `${task.id.stdout}` interpolation with defaults, Levenshtein-powered validation hints, matrix expansion, and `extends` inheritance.
- **Content-Addressed Caching**: Input/output/env/command SHA-256 fingerprinting with LRU eviction and `explain` cache predictions.
- **Parallel Scheduler**: Bounded concurrency, fail-fast or keep-going execution, retries with exponential backoff & jitter, timeouts with `AbortController`, boolean `if` guards, dry-run mode, and lifecycle hooks.
- **Reporters & Plugins**: `plain`, `tree`, `jsonl`, `table`, `gha`, and `histogram` reporters plus `timing`, `env-guard`, and `summary-file` plugins.
- **Full CLI**: `run`, `graph`, `list`, `validate`, `explain`, `cache`, `matrix`, `init`, and `doctor`.

## Quick Start

```bash
node bin/forgeflow.mjs init
node bin/forgeflow.mjs validate
node bin/forgeflow.mjs graph -f mermaid
node bin/forgeflow.mjs run -r tree
```

## Library Usage

```js
import { DirectedGraph, Scheduler, TreeReporter } from './src/index.mjs';

const graph = new DirectedGraph();
graph.addNode('lint', { fn: async () => 'lint ok' });
graph.addNode('test', { fn: async () => 'test ok' });
graph.addNode('build', { fn: async () => 'build ok' });
graph.addEdge('lint', 'build');
graph.addEdge('test', 'build');

const summary = await new Scheduler({ concurrency: 2 }).run(graph);
new TreeReporter().report(summary);
```

## Testing & Benchmarks

```bash
npm test
npm run bench
```

## Documentation

- [Architecture](docs/architecture.md)
- [Workflow Specification](docs/workflow-spec.md)
- [Incremental Caching](docs/caching.md)
- [CLI Reference](docs/cli.md)
- [Plugins](docs/plugins.md)

## License

MIT
