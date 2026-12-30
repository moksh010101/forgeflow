# forgeflow

A zero-dependency Node.js (pure ESM `.mjs`) DAG workflow and incremental build task runner.

## Highlights

- **Topological planner**: Kahn sort, cycle detection with path trace, parallel execution layers, critical path analysis.
- **Parallel scheduler**: concurrency-limited execution, fail-fast or keep-going, retries with capped jitter backoff, lifecycle hooks.
- **Incremental caching**: SHA-256 content-addressed cache store with LRU eviction and input/output/env fingerprinting.
- **Config pipeline**: TOML-lite & JSON workflow loader, `${env.VAR}` interpolation, schema validation with Levenshtein suggestions, matrix expansion, `extends` inheritance.
- **CLI & reporters**: `run`, `graph`, `list`, `validate`, `explain`, `cache`, `init`, `doctor`, `matrix` with `plain`, `tree`, `jsonl`, `table`, `gha`, and `histogram` reporters.

## Quick Start

```bash
node --test
node bin/forgeflow.mjs --help
```
