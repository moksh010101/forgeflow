# Changelog

## 1.0.0

### Added
- Zero-dependency ESM DAG engine with topological sort, exact cycle detection, parallel layers, transitive queries, critical path, diamond detection, and ASCII/DOT/Mermaid/JSON exporters.
- JSON and TOML-lite workflow config parser with variable interpolation, Levenshtein schema diagnostics, matrix expansion, and `extends` inheritance.
- Content-addressed cache store with LRU eviction and input/output/env/command fingerprinting.
- Parallel DAG scheduler with fail-fast/keep-going modes, retries with exponential backoff and jitter, boolean `if` conditions, timeouts, lifecycle hooks, and dry-run planning.
- Six built-in reporters (`plain`, `tree`, `jsonl`, `table`, `gha`, `histogram`).
- Plugin registry and built-in plugins (`timing`, `env-guard`, `summary-file`).
- CLI (`forgeflow`) with `run`, `graph`, `list`, `validate`, `explain`, `cache`, `matrix`, `init`, and `doctor` subcommands.
- Full `node:test` test suite, documentation, examples, and DAG benchmarks.
