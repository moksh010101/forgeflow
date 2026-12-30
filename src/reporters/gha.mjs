import { formatDuration } from '../utils/duration.mjs';

/**
 * Escape text for GitHub Actions workflow command data payload.
 * @param {string} value
 */
export function escapeGhaData(value) {
  return String(value).replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
}

/**
 * GitHub Actions annotations and collapsible log-group reporter.
 */
export class GhaReporter {
  /** @param {{ write?: (line: string) => void }} [options] */
  constructor(options = {}) {
    this.write = options.write ?? ((line) => process.stdout.write(`${line}\n`));
  }

  /** @param {import('../runner/scheduler.mjs').Scheduler} scheduler */
  attach(scheduler) {
    scheduler.on('task:complete', (res) => {
      if (res.status === 'cached') {
        this.write(`::notice title=${escapeGhaData(res.id)}::Cache hit (${formatDuration(res.durationMs ?? 0)})`);
      }
    });
    scheduler.on('task:fail', (res) => {
      const msg = res.reason ?? res.stderr ?? res.error?.message ?? `exit code ${res.exitCode}`;
      this.write(`::error title=${escapeGhaData(res.id)}::${escapeGhaData(String(msg).trim().slice(0, 400))}`);
    });
    scheduler.on('task:skip', (res) => {
      const reason = res.reason ?? 'skipped';
      this.write(`::warning title=${escapeGhaData(res.id)}::${escapeGhaData(reason)}`);
    });
  }

  /** @param {any} summary */
  report(summary) {
    this.write(`::group::forgeflow summary (${formatDuration(summary.durationMs)})`);
    this.write(`ok=${summary.ok}`);
    this.write(`passed=${summary.counts.passed} cached=${summary.counts.cached} failed=${summary.counts.failed} skipped=${summary.counts.skipped}`);
    this.write(`speedup=${summary.speedup}x`);
    this.write('::endgroup::');
  }
}
