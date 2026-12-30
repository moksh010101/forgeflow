import { formatDuration } from '../utils/duration.mjs';

export const STATUS_SYMBOLS = {
  passed: '✓',
  cached: '↺',
  failed: '✗',
  skipped: '○',
  'dry-run': '◌',
};

/**
 * Format a task status symbol with optional ANSI color codes.
 * @param {string} status
 * @param {boolean} useColor
 * @returns {string}
 */
export function colorizeStatus(status, useColor = false) {
  const sym = STATUS_SYMBOLS[status] ?? '?';
  if (!useColor) return sym;
  const codes = {
    passed: '32',
    cached: '36',
    failed: '31',
    skipped: '33',
    'dry-run': '90',
  };
  const code = codes[status] ?? '0';
  return `\x1b[${code}m${sym}\x1b[0m`;
}

/**
 * Simple line-oriented reporter suitable for CI logs and non-TTY output.
 */
export class PlainReporter {
  /**
   * @param {{ write?: (line: string) => void, color?: boolean, showStdout?: boolean }} [options]
   */
  constructor(options = {}) {
    this.write = options.write ?? ((line) => process.stdout.write(`${line}\n`));
    this.color = options.color ?? false;
    this.showStdout = options.showStdout ?? false;
  }

  /** @param {import('../runner/scheduler.mjs').Scheduler} scheduler */
  attach(scheduler) {
    scheduler.on('run:start', (ev) => {
      const mode = ev.dryRun ? ' (dry-run)' : '';
      this.write(`forgeflow: running ${ev.totalTasks} task(s) across ${ev.layers.length} layer(s)${mode}`);
    });
    scheduler.on('task:complete', (res) => this.onTask(res));
    scheduler.on('task:fail', (res) => this.onTask(res));
    scheduler.on('task:skip', (res) => this.onTask(res));
  }

  /** @param {any} res */
  onTask(res) {
    const sym = colorizeStatus(res.status, this.color);
    const dur = formatDuration(res.durationMs ?? 0);
    const extra = res.reason ? ` (${res.reason})` : res.attempts > 1 ? ` (attempt ${res.attempts})` : '';
    this.write(`${sym} ${res.id} [${res.status}] ${dur}${extra}`);
    if (this.showStdout && res.stdout) {
      for (const line of String(res.stdout).trimEnd().split('\n')) {
        this.write(`  | ${line}`);
      }
    }
    if (res.status === 'failed' && res.stderr) {
      for (const line of String(res.stderr).trimEnd().split('\n').slice(-10)) {
        this.write(`  ! ${line}`);
      }
    }
  }

  /** @param {any} summary */
  report(summary) {
    const { counts } = summary;
    const parts = [
      `${counts.passed} passed`,
      `${counts.cached} cached`,
      `${counts.failed} failed`,
      `${counts.skipped} skipped`,
    ];
    if (counts.dryRun) parts.push(`${counts.dryRun} dry-run`);
    const tag = summary.ok ? 'SUCCESS' : 'FAILED';
    this.write(`\n${tag}: ${parts.join(', ')} in ${formatDuration(summary.durationMs)} (speedup ${summary.speedup}x)`);
  }
}
