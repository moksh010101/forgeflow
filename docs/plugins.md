# Plugins

Plugins attach lifecycle hooks to a `Scheduler` through `PluginRegistry`.

```js
import {
  PluginRegistry,
  createTimingPlugin,
  createEnvGuardPlugin,
  createSummaryFilePlugin,
  Scheduler,
} from 'forgeflow';

const timing = createTimingPlugin();
const registry = new PluginRegistry()
  .register(timing)
  .register(createEnvGuardPlugin(['CI']))
  .register(createSummaryFilePlugin('./reports/summary.json'));

const scheduler = new Scheduler({ concurrency: 4 });
registry.applyTo(scheduler);
```

## Built-in Plugins

- **timing**: tracks durations and computes `avgMs`, `p50Ms`, `p95Ms`, and `maxMs`.
- **env-guard**: fails fast on `run:start` when required env vars are missing.
- **summary-file**: writes atomic JSON run summaries via `writeSummary(summary)`.
