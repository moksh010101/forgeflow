import { formatDuration } from '../utils/duration.mjs';

/**
 * Pad a cell value to a target width.
 * @param {string} value
 * @param {number} width
 * @param {'left'|'right'} [align]
 */
function pad(value, width, align = 'left') {
  const s = String(value);
  if (s.length >= width) return s;
  const gap = ' '.repeat(width - s.length);
  return align === 'right' ? gap + s : s + gap;
}

/**
 * Render an aligned ASCII summary table of task results.
 */
export class TableReporter {
  /** @param {{ write?: (line: string) => void }} [options] */
  constructor(options = {}) {
    this.write = options.write ?? ((line) => process.stdout.write(`${line}\n`));
  }

  /** @param {any} summary */
  render(summary) {
    const headers = ['TASK', 'STATUS', 'DURATION', 'ATTEMPTS', 'NOTE'];
    const aligns = ['left', 'left', 'right', 'right', 'left'];
    const rows = (summary.order ?? Object.keys(summary.results)).map((id) => {
      const res = summary.results[id] ?? { status: 'skipped', durationMs: 0, attempts: 0 };
      const note = res.reason ?? (res.error ? String(res.error.message ?? res.error) : '');
      return [
        id,
        res.status,
        formatDuration(res.durationMs ?? 0),
        String(res.attempts ?? 0),
        note.slice(0, 48),
      ];
    });
    const widths = headers.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)));
    const sep = `+-${widths.map((w) => '-'.repeat(w)).join('-+-')}-+`;
    const fmtRow = (cols) => `| ${cols.map((c, i) => pad(c, widths[i], aligns[i])).join(' | ')} |`;
    const lines = [sep, fmtRow(headers), sep, ...rows.map(fmtRow), sep];
    lines.push(
      `Total: ${summary.counts.total} | Passed: ${summary.counts.passed} | Cached: ${summary.counts.cached} | Failed: ${summary.counts.failed} | Skipped: ${summary.counts.skipped} | Wall: ${formatDuration(summary.durationMs)}`,
    );
    return lines.join('\n');
  }

  /** @param {any} summary */
  report(summary) {
    this.write(this.render(summary));
  }
}
