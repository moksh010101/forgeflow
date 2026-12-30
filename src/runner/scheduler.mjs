import { cpus } from 'node:os';
import { performance } from 'node:perf_hooks';
import { EventEmitter } from '../utils/emitter.mjs';
import { criticalPath, executionLayers, subgraph, topologicalSort } from '../graph/algorithms.mjs';
import { CacheStore } from '../cache/store.mjs';
import { checkOutputsExist, computeTaskFingerprint } from '../cache/fingerprint.mjs';
import { evaluateCondition } from './conditions.mjs';
import { executeTask, makeTaskResult } from './executor.mjs';
import { interpolateDeep } from '../config/interpolate.mjs';
import { executeWithRetry } from './retry.mjs';

/**
 * Concurrency-limited DAG task scheduler supporting parallel execution,
 * fail-fast/keep-going, retries, incremental caching, conditions, and hooks.
 */
export class Scheduler extends EventEmitter {
  /**
   * @param {{
   *   concurrency?: number,
   *   failFast?: boolean,
   *   dryRun?: boolean,
   *   useCache?: boolean,
   *   cacheStore?: CacheStore,
   *   cwd?: string,
   *   env?: Record<string, string | undefined>,
   *   vars?: Record<string, any>,
   *   hooks?: {
   *     beforeRun?: (ctx: any) => unknown,
   *     afterRun?: (summary: any) => unknown,
   *     beforeTask?: (id: string, task: any, ctx: any) => unknown,
   *     afterTask?: (id: string, result: any, ctx: any) => unknown,
   *     onError?: (id: string, result: any, ctx: any) => unknown,
   *     finally?: (summary: any) => unknown
   *   }
   * }} [options]
   */
  constructor(options = {}) {
    super();
    this.concurrency = Math.max(1, options.concurrency ?? Math.max(1, cpus().length));
    this.failFast = options.failFast ?? true;
    this.dryRun = options.dryRun ?? false;
    this.useCache = options.useCache ?? Boolean(options.cacheStore);
    this.cacheStore = options.cacheStore ?? null;
    this.cwd = options.cwd ?? process.cwd();
    this.env = options.env ?? {};
    this.vars = options.vars ?? {};
    this.hooks = options.hooks ?? {};
  }

  /**
   * Run a DAG workflow and return structured per-task results and summary metrics.
   * @param {import('../graph/dag.mjs').DirectedGraph<Record<string, any>>} fullGraph
   * @param {{ targets?: string[], signal?: AbortSignal }} [runOptions]
   */
  async run(fullGraph, runOptions = {}) {
    const startTime = performance.now();
    const graph = runOptions.targets && runOptions.targets.length > 0
      ? subgraph(fullGraph, runOptions.targets, { includeDeps: true })
      : fullGraph.clone();

    // Validate acyclic ordering eagerly.
    const order = topologicalSort(graph);
    const layers = executionLayers(graph);

    /** @type {Record<string, import('./executor.mjs').TaskResult>} */
    const results = {};
    /** @type {Record<string, any>} */
    const outputs = {};
    /** @type {Record<string, string>} */
    const fingerprints = {};

    const controller = new AbortController();
    const onParentAbort = () => controller.abort(runOptions.signal?.reason);
    const maxParallelObserved = { value: 0 };
    if (runOptions.signal) {
      if (runOptions.signal.aborted) onParentAbort();
      else runOptions.signal.addEventListener('abort', onParentAbort, { once: true });
    }

    /** @type {Map<string, number>} */
    const remainingDeps = new Map();
    /** @type {Set<string>} */
    const pending = new Set(order);
    /** @type {string[]} */
    const ready = [];
    let runningCount = 0;
    let failedAny = false;
    let abortedRun = false;

    for (const id of order) {
      const deg = graph.inDegree(id);
      remainingDeps.set(id, deg);
      if (deg === 0) ready.push(id);
    }

    const runCtx = { cwd: this.cwd, env: this.env, vars: this.vars, graph, layers, dryRun: this.dryRun };
    await this.hooks.beforeRun?.(runCtx);
    await this.emitAsync('run:start', { totalTasks: order.length, layers, dryRun: this.dryRun });

    const markSkippedCascade = (/** @type {string} */ rootId, /** @type {string} */ reason) => {
      const queue = [rootId];
      while (queue.length > 0) {
        const current = /** @type {string} */ (queue.shift());
        if (!pending.has(current)) continue;
        pending.delete(current);
        const res = makeTaskResult(current, 'skipped', { reason });
        results[current] = res;
        this.emit('task:skip', res);
        for (const next of graph.successors(current)) {
          queue.push(next);
        }
      }
    };

    const runSingleTask = async (/** @type {string} */ id) => {
      const task = graph.getNode(id) ?? {};
      const condCtx = {
        env: { ...process.env, ...this.env, ...(task.env ?? {}) },
        vars: this.vars,
        matrix: task._matrix ?? {},
        tasks: results,
        outputs,
        dryRun: this.dryRun,
      };

      if (task.if !== undefined && !evaluateCondition(task.if, condCtx, { cwd: this.cwd })) {
        const skipped = makeTaskResult(id, 'skipped', { reason: `condition false: ${task.if}` });
        results[id] = skipped;
        await this.emitAsync('task:skip', skipped);
        return skipped;
      }

      if (this.dryRun) {
        const dry = makeTaskResult(id, 'dry-run', { reason: 'dry-run mode' });
        results[id] = dry;
        await this.emitAsync('task:complete', dry);
        return dry;
      }

      // Compute fingerprint if caching is active.
      /** @type {string | undefined} */
      let cacheKey;
      const taskCacheable = this.useCache && this.cacheStore && task.cache !== false;
      if (taskCacheable && this.cacheStore) {
        /** @type {Record<string, string>} */
        const depHashes = {};
        for (const dep of graph.predecessors(id)) {
          if (fingerprints[dep]) depHashes[dep] = fingerprints[dep];
        }
        const fp = await computeTaskFingerprint(task, {
          cwd: task.cwd ?? this.cwd,
          env: this.env,
          depHashes,
        });
        cacheKey = fp.key;
        fingerprints[id] = fp.key;
        const cached = await this.cacheStore.get(fp.key);
        if (cached) {
          const outCheck = await checkOutputsExist(task.cwd ?? this.cwd, task.outputs ?? []);
          if (outCheck.allExist) {
            const hit = makeTaskResult(id, 'cached', {
              stdout: cached.value?.stdout ?? '',
              stderr: cached.value?.stderr ?? '',
              output: cached.value?.output,
              cacheKey: fp.key,
              reason: 'cache hit',
            });
            results[id] = hit;
            if (hit.output !== undefined) outputs[id] = hit.output;
            await this.emitAsync('task:cache-hit', hit);
            await this.emitAsync('task:complete', hit);
            return hit;
          }
        }
      }

      await this.hooks.beforeTask?.(id, task, runCtx);
      await this.emitAsync('task:start', { id, task });

      const resolvedTask = task.cmd
        ? {
            ...task,
            cmd: interpolateDeep(task.cmd, {
              env: { ...process.env, ...this.env, ...(task.env ?? {}) },
              vars: this.vars,
              matrix: task._matrix ?? {},
              tasks: Object.fromEntries(
                Object.entries(results).map(([tid, r]) => [tid, { stdout: r.stdout.trim(), stderr: r.stderr.trim(), output: r.output, status: r.status }]),
              ),
            }),
          }
        : task;

      const retryRes = await executeWithRetry(
        async (attempt) => {
          if (attempt > 1) {
            await this.emitAsync('task:retry', { id, attempt });
          }
          return executeTask(id, resolvedTask, {
            cwd: this.cwd,
            env: this.env,
            signal: controller.signal,
            outputs,
            onStdout: (chunk) => this.emit('task:stdout', { id, chunk }),
            onStderr: (chunk) => this.emit('task:stderr', { id, chunk }),
          });
        },
        task.retry,
        {
          signal: controller.signal,
          shouldRetryResult: (res) => res.status === 'failed' && !res.aborted,
        },
      );

      const finalRes = {
        ...retryRes.value,
        attempts: retryRes.attempts,
        ...(cacheKey ? { cacheKey } : {}),
      };
      results[id] = finalRes;
      if (finalRes.output !== undefined) outputs[id] = finalRes.output;

      if (finalRes.status === 'passed' && taskCacheable && this.cacheStore && cacheKey) {
        await this.cacheStore.set(
          cacheKey,
          { stdout: finalRes.stdout, stderr: finalRes.stderr, output: finalRes.output },
          { task: id, durationMs: finalRes.durationMs },
        );
      }

      if (finalRes.status === 'failed') {
        await this.hooks.onError?.(id, finalRes, runCtx);
        await this.emitAsync('task:fail', finalRes);
      } else {
        await this.emitAsync('task:complete', finalRes);
      }
      await this.hooks.afterTask?.(id, finalRes, runCtx);
      return finalRes;
    };

    try {
      await new Promise((resolveDone) => {
        const pump = () => {
          if (pending.size === 0 && runningCount === 0) {
            resolveDone(undefined);
            return;
          }
          ready.sort();
          while (runningCount < this.concurrency && ready.length > 0 && !abortedRun) {
            const nextId = /** @type {string} */ (ready.shift());
            if (!pending.has(nextId)) continue;
            pending.delete(nextId);
            runningCount += 1;
            if (runningCount > maxParallelObserved.value) {
              maxParallelObserved.value = runningCount;
            }

            runSingleTask(nextId)
              .then((res) => {
                if (res.status === 'failed') {
                  const task = graph.getNode(nextId) ?? {};
                  if (!task.continueOnError) {
                    failedAny = true;
                    if (this.failFast) {
                      abortedRun = true;
                      controller.abort();
                    } else {
                      for (const dep of graph.successors(nextId)) {
                        markSkippedCascade(dep, `dependency "${nextId}" failed`);
                      }
                      return;
                    }
                  }
                }
                if (abortedRun) {
                  for (const rem of [...pending]) {
                    markSkippedCascade(rem, 'aborted due to fail-fast');
                  }
                  return;
                }
                for (const succ of graph.successors(nextId)) {
                  const deg = (remainingDeps.get(succ) ?? 1) - 1;
                  remainingDeps.set(succ, deg);
                  if (deg === 0 && pending.has(succ)) {
                    ready.push(succ);
                  }
                }
              })
              .finally(() => {
                runningCount -= 1;
                pump();
              });
          }

          if (runningCount === 0 && ready.length === 0 && pending.size > 0) {
            for (const rem of [...pending]) {
              markSkippedCascade(rem, abortedRun ? 'aborted due to fail-fast' : 'upstream dependency failed');
            }
            resolveDone(undefined);
          }
        };

        pump();
      });

      const totalDurationMs = Math.max(0, performance.now() - startTime);
      const list = order.map((id) => results[id]).filter(Boolean);
      const counts = {
        total: order.length,
        passed: list.filter((r) => r.status === 'passed').length,
        cached: list.filter((r) => r.status === 'cached').length,
        failed: list.filter((r) => r.status === 'failed').length,
        skipped: list.filter((r) => r.status === 'skipped').length,
        dryRun: list.filter((r) => r.status === 'dry-run').length,
      };
      const sumTaskDurationMs = list.reduce((sum, r) => sum + (r.durationMs ?? 0), 0);
      const speedup = totalDurationMs > 0 ? Number((sumTaskDurationMs / totalDurationMs).toFixed(2)) : 1;
      const cp = criticalPath(graph, (id) => results[id]?.durationMs ?? 0);
      const summary = {
        ok: !failedAny && counts.failed === 0,
        durationMs: totalDurationMs,
        sumTaskDurationMs,
        speedup,
        concurrency: this.concurrency,
        maxParallelObserved: maxParallelObserved.value,
        layers,
        order,
        counts,
        criticalPath: cp,
        results,
        outputs,
      };

      await this.hooks.afterRun?.(summary);
      await this.emitAsync('run:complete', summary);
      await this.hooks.finally?.(summary);
      return summary;
    } finally {
      runOptions.signal?.removeEventListener('abort', onParentAbort);
    }
  }

  /**
   * Explain why each task in a workflow would run or hit cache without executing it.
   * @param {import('../graph/dag.mjs').DirectedGraph<Record<string, any>>} fullGraph
   * @param {{ targets?: string[] }} [options]
   */
  async explain(fullGraph, options = {}) {
    const graph = options.targets && options.targets.length > 0
      ? subgraph(fullGraph, options.targets, { includeDeps: true })
      : fullGraph.clone();
    const order = topologicalSort(graph);
    /** @type {Record<string, string>} */
    const fpMap = {};
    /** @type {Array<{ id: string, deps: string[], action: string, cacheKey?: string, reason: string }>} */
    const plan = [];

    for (const id of order) {
      const task = graph.getNode(id) ?? {};
      const deps = graph.predecessors(id).sort();
      if (task.if !== undefined && !evaluateCondition(task.if, { env: { ...process.env, ...this.env, ...(task.env ?? {}) }, vars: this.vars, matrix: task._matrix ?? {}, dryRun: this.dryRun }, { cwd: this.cwd })) {
        plan.push({ id, deps, action: 'skip', reason: `condition false: ${task.if}` });
        continue;
      }
      if (!this.cacheStore || task.cache === false) {
        plan.push({ id, deps, action: 'run', reason: task.cache === false ? 'cache disabled' : 'no cache store' });
        continue;
      }
      /** @type {Record<string, string>} */
      const depHashes = {};
      for (const dep of deps) {
        if (fpMap[dep]) depHashes[dep] = fpMap[dep];
      }
      const fp = await computeTaskFingerprint(task, {
        cwd: task.cwd ?? this.cwd,
        env: this.env,
        depHashes,
      });
      fpMap[id] = fp.key;
      const cached = await this.cacheStore.get(fp.key);
      if (!cached) {
        plan.push({ id, deps, action: 'run', cacheKey: fp.key, reason: 'cache miss' });
        continue;
      }
      const outCheck = await checkOutputsExist(task.cwd ?? this.cwd, task.outputs ?? []);
      if (!outCheck.allExist) {
        plan.push({ id, deps, action: 'run', cacheKey: fp.key, reason: `missing outputs: ${outCheck.missing.join(', ')}` });
        continue;
      }
      plan.push({ id, deps, action: 'cached', cacheKey: fp.key, reason: 'up-to-date cache hit' });
    }
    return { order, layers: executionLayers(graph), plan };
  }
}
