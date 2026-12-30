# Architecture

ForgeFlow is structured as six zero-dependency ESM layers:

1. **Utilities (`src/utils/`)**: SHA-256 hashing, atomic filesystem writes, duration parsing, async-friendly `EventEmitter`.
2. **Graph Engine (`src/graph/`)**: `DirectedGraph`, Kahn topological sort, exact cycle traces, parallel layers, transitive queries, critical path, diamond detection, and ASCII/DOT/Mermaid/JSON exporters.
3. **Config Layer (`src/config/`)**: JSON + TOML-lite parser, `${env.*}` / `${vars.*}` / `${task.*.stdout}` interpolation, Levenshtein-assisted schema validator, matrix expander, and `extends` inheritance loader.
4. **Cache Layer (`src/cache/`)**: Content-addressed local cache store with LRU eviction and input/output/env/command fingerprinting.
5. **Runner (`src/runner/`)**: Boolean `if` condition evaluator, command/function executor with timeout & `AbortController`, exponential backoff retry engine, and concurrency-limited `Scheduler`.
6. **Presentation (`src/reporters/`, `src/plugins/`, `src/cli/`)**: Six reporters, lifecycle plugin registry, and CLI entrypoint (`bin/forgeflow.mjs`).
