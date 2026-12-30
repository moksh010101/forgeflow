# CLI Reference

```bash
forgeflow init                  # Create starter forgeflow.json
forgeflow validate              # Validate config schema & DAG acyclicity
forgeflow list                  # Print tasks in topological order
forgeflow graph -f mermaid      # Export DAG (ascii, dot, mermaid, json)
forgeflow explain               # Preview execution vs cache hits
forgeflow run -j 4 -r tree      # Run workflow with concurrency 4 & tree reporter
forgeflow run --dry-run build   # Dry-run build and its transitive deps
forgeflow cache stats           # Inspect cache usage
forgeflow matrix                # Expand matrix task combinations
forgeflow doctor                # Verify Node.js runtime health
```

## Reporters

Available via `-r` / `--reporter`:

- `plain` — compact line-oriented log output
- `tree` — parallel execution layers and critical path
- `jsonl` — structured JSON Lines telemetry
- `table` — aligned ASCII summary table
- `gha` — GitHub Actions annotations & log groups
- `histogram` — horizontal duration bar chart
