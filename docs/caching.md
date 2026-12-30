# Incremental Caching

ForgeFlow uses a content-addressed cache store (`src/cache/store.mjs`) keyed by a deterministic SHA-256 fingerprint combining:

- Task command string (`run`)
- Resolved working directory and selected `env` subset
- Digests of all files matching `inputs` globs
- Upstream dependency fingerprints

When a task completes successfully, its outputs metadata and stdout are stored atomically. On subsequent runs, `isTaskUpToDate` verifies both fingerprint equality and existence of declared `outputs` before marking the task `cached`.

## CLI Commands

```bash
forgeflow cache stats
forgeflow cache prune
forgeflow cache clear
forgeflow explain
```
