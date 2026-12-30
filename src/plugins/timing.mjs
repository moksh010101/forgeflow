/**
 * Built-in plugin that records per-task timing statistics and percentiles.
 */
export function createTimingPlugin() {
  /** @type {Map<string, number>} */
  const durations = new Map();

  const record = (/** @type {any} */ res) => {
    if (res && typeof res.id === 'string') {
      durations.set(res.id, Math.max(0, res.durationMs ?? 0));
    }
  };

  return {
    name: 'timing',
    hooks: {
      'task:complete': record,
      'task:fail': record,
    },
    getStats() {
      const values = [...durations.values()].sort((a, b) => a - b);
      const count = values.length;
      if (count === 0) {
        return { count: 0, totalMs: 0, avgMs: 0, p50Ms: 0, p95Ms: 0, maxMs: 0, entries: {} };
      }
      const totalMs = values.reduce((a, b) => a + b, 0);
      const p = (q) => values[Math.min(count - 1, Math.floor((count - 1) * q))];
      return {
        count,
        totalMs,
        avgMs: totalMs / count,
        p50Ms: p(0.5),
        p95Ms: p(0.95),
        maxMs: values[count - 1],
        entries: Object.fromEntries(durations),
      };
    },
    reset() {
      durations.clear();
    },
  };
}
