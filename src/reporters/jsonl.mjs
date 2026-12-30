/**
 * Structured JSON Lines reporter for machine ingestion and telemetry pipelines.
 */
export class JsonlReporter {
  /** @param {{ write?: (line: string) => void, clock?: () => string }} [options] */
  constructor(options = {}) {
    this.write = options.write ?? ((line) => process.stdout.write(`${line}\n`));
    this.clock = options.clock ?? (() => new Date().toISOString());
  }

  /**
   * @param {string} event
   * @param {Record<string, any>} payload
   */
  emitRecord(event, payload) {
    this.write(JSON.stringify({ ts: this.clock(), event, ...payload }));
  }

  /** @param {import('../runner/scheduler.mjs').Scheduler} scheduler */
  attach(scheduler) {
    scheduler.on('run:start', (ev) => this.emitRecord('run:start', { totalTasks: ev.totalTasks, dryRun: ev.dryRun }));
    scheduler.on('task:complete', (res) => this.emitRecord('task:complete', this.compactResult(res)));
    scheduler.on('task:fail', (res) => this.emitRecord('task:fail', this.compactResult(res)));
    scheduler.on('task:skip', (res) => this.emitRecord('task:skip', this.compactResult(res)));
  }

  /** @param {any} res */
  compactResult(res) {
    return {
      id: res.id,
      status: res.status,
      durationMs: Number((res.durationMs ?? 0).toFixed(3)),
      exitCode: res.exitCode ?? null,
      attempts: res.attempts ?? 1,
      reason: res.reason ?? null,
    };
  }

  /** @param {any} summary */
  report(summary) {
    this.emitRecord('run:summary', {
      ok: summary.ok,
      durationMs: Number((summary.durationMs ?? 0).toFixed(3)),
      speedup: summary.speedup,
      counts: summary.counts,
      criticalPath: summary.criticalPath?.path ?? [],
    });
  }
}
