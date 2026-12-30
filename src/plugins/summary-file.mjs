import { atomicWriteJson } from '../utils/fs.mjs';

/**
 * Built-in plugin that persists run summaries atomically as JSON.
 * @param {string} outputPath
 */
export function createSummaryFilePlugin(outputPath) {
  let lastWrittenPath = null;
  return {
    name: 'summary-file',
    outputPath,
    async writeSummary(summary) {
      const payload = {
        generatedAt: new Date().toISOString(),
        ok: summary.ok,
        durationMs: summary.durationMs,
        speedup: summary.speedup,
        counts: summary.counts,
        criticalPath: summary.criticalPath,
        tasks: Object.fromEntries(
          Object.entries(summary.results ?? {}).map(([id, r]) => [
            id,
            {
              status: r.status,
              durationMs: r.durationMs,
              exitCode: r.exitCode ?? null,
              attempts: r.attempts ?? 1,
              reason: r.reason ?? null,
            },
          ]),
        ),
      };
      await atomicWriteJson(outputPath, payload);
      lastWrittenPath = outputPath;
      return payload;
    },
    getLastWrittenPath() {
      return lastWrittenPath;
    },
  };
}
