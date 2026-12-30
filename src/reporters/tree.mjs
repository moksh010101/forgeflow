import { formatDuration } from '../utils/duration.mjs';
import { STATUS_SYMBOLS } from './plain.mjs';

/**
 * Layer-grouped execution tree reporter visualizing parallel DAG waves.
 */
export class TreeReporter {
  /** @param {{ write?: (line: string) => void }} [options] */
  constructor(options = {}) {
    this.write = options.write ?? ((line) => process.stdout.write(`${line}\n`));
  }

  /** @param {any} summary */
  report(summary) {
    const layers = summary.layers ?? [];
    this.write(`Workflow Execution Tree (${summary.counts.total} tasks, ${layers.length} layers)`);
    layers.forEach((layer, idx) => {
      const isLastLayer = idx === layers.length - 1;
      const layerBranch = isLastLayer ? '└─' : '├─';
      const pipe = isLastLayer ? '   ' : '│  ';
      this.write(`${layerBranch} Layer ${idx + 1} (${layer.length} task${layer.length === 1 ? '' : 's'})`);
      layer.forEach((id, tIdx) => {
        const res = summary.results[id] ?? { status: 'skipped', durationMs: 0 };
        const isLastTask = tIdx === layer.length - 1;
        const branch = isLastTask ? '└─' : '├─';
        const sym = STATUS_SYMBOLS[res.status] ?? '?';
        const dur = formatDuration(res.durationMs ?? 0);
        const note = res.reason ? ` — ${res.reason}` : '';
        this.write(`${pipe}${branch} ${sym} ${id} (${res.status}, ${dur})${note}`);
      });
    });
    if (summary.criticalPath?.path?.length) {
      this.write(
        `Critical path: ${summary.criticalPath.path.join(' -> ')} (${formatDuration(summary.criticalPath.durationMs)})`,
      );
    }
  }
}
