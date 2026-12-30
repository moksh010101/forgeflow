# Workflow Specification

ForgeFlow supports both `forgeflow.json` and TOML-lite `forgeflow.toml` files.

## Top-Level Keys

- `name`: workflow display name
- `vars`: reusable variables accessible via `${vars.key}`
- `env`: workflow-level environment variables
- `defaults`: shared task fields merged into every task
- `extends`: path to a base workflow configuration file
- `cacheDir`: cache directory path (default `.forgeflow-cache`)
- `tasks`: map of task ID to task definition

## Task Keys

- `cmd`: shell command string
- `run`: JavaScript function (when using the programmatic API)
- `deps`: array of upstream task IDs
- `inputs`: glob patterns included in cache fingerprinting
- `outputs`: output paths required for cache reuse
- `env`: task-specific environment overrides
- `cwd`: working directory relative to project root
- `timeout`: human duration (`500ms`, `30s`, `2m`)
- `retry`: attempt count or `{ maxAttempts, backoff, delay, jitter }`
- `if`: boolean guard expression (e.g. `env.CI == 'true' && !vars.skip`)
- `continueOnError`: allow downstream execution on failure
- `matrix`: axis map for matrix expansion with optional `exclude`/`include`
