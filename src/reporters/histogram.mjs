import { formatDuration } from '../utils/duration.mjs';

/**
 * Horizontal ASCII bar chart comparing task execution durations.
 */
export class HistogramReporter {
  /** @param {{ write?: (line: string) => void, barWidth?: number, barChar?: string }} [options] */
  constructor(options = {}) {
    this.write = options.write ?? ((line) => process.stdout.write(`${line}\n`));
    this.barWidth = options.barWidth ?? 32;
    this.barChar = options.barChar ?? '█';
  }

  /** @param {any} summary */
  render(summary) {
    const entries = Object.values(summary.results ?? {})
      .map((r) => ({ id: r.id, status: r.status, ms: Math.max(0, r.durationMs ?? 0) }))
      .sort((a, b) => b.ms - a.ms);
    if (entries.length === 0) return 'No task timings recorded.';
    const maxMs = Math.max(entries[0].ms, 0.001);
    const labelWidth = Math.max(...entries.map((e) => e.id.length));
    const lines = ['Task Duration Histogram:'];
    for (const entry of entries) {
      const len = entry.ms === 0 ? 0 : Math.max(1, Math.round((entry.ms / maxMs) * this.barWidth));
      const bar = this.barChar.repeat(len);
      lines.push(`  ${entry.id.padEnd(labelWidth)} | ${bar.padEnd(this.barWidth)} ${formatDuration(entry.ms)} [${entry.status}]`);
    }
    return lines.join('\n');
  }

  /** @param {any} summary */
  report(summary) {
    this.write(this.render(summary));
  }
}
