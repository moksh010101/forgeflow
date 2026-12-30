import { resolve, join } from 'node:path';
import { pathExists, atomicWriteJson } from '../utils/fs.mjs';
import { loadWorkflowFile } from '../config/loader.mjs';
import { expandTaskMatrices } from '../config/matrix.mjs';
import { DirectedGraph } from '../graph/dag.mjs';
import { executionLayers, topologicalSort, validateGraph } from '../graph/algorithms.mjs';
import { formatGraph } from '../graph/export.mjs';
import { CacheStore } from '../cache/store.mjs';
import { Scheduler } from '../runner/scheduler.mjs';
import { createReporter } from '../reporters/index.mjs';
import { ValidationError } from '../errors.mjs';

const DEFAULT_CONFIGS = ['forgeflow.json', 'forgeflow.toml'];

/**
 * Resolve workflow file path from explicit flag or defaults in cwd.
 * @param {string | undefined} explicit
 * @param {string} cwd
 */
export async function resolveConfigPath(explicit, cwd = process.cwd()) {
  if (explicit) return resolve(cwd, explicit);
  for (const name of DEFAULT_CONFIGS) {
    const candidate = resolve(cwd, name);
    if (await pathExists(candidate)) return candidate;
  }
  return resolve(cwd, DEFAULT_CONFIGS[0]);
}

/**
 * Build a DirectedGraph from a loaded, normalized workflow object.
 * @param {any} workflow
 */
export function buildWorkflowGraph(workflow) {
  const expandedTasks = expandTaskMatrices(workflow.tasks ?? {});
  const graph = new DirectedGraph();
  for (const [id, task] of Object.entries(expandedTasks)) {
    graph.addNode(id, task);
  }
  for (const [id, task] of Object.entries(expandedTasks)) {
    for (const dep of task.deps ?? []) {
      graph.addEdge(dep, id);
    }
  }
  return graph;
}

/** @param {{ flags: any, positionals: string[], cwd?: string, out?: (s: string) => void }} ctx */
export async function cmdRun(ctx) {
  const cwd = ctx.cwd ?? process.cwd();
  const out = ctx.out ?? ((s) => process.stdout.write(`${s}\n`));
  const cfgPath = await resolveConfigPath(ctx.flags.config, cwd);
  const workflow = await loadWorkflowFile(cfgPath);
  const graph = buildWorkflowGraph(workflow);
  const useCache = !ctx.flags['no-cache'];
  const cacheDir = resolve(cwd, ctx.flags['cache-dir'] ?? workflow.cacheDir ?? '.forgeflow-cache');
  const cacheStore = useCache ? new CacheStore(cacheDir) : undefined;
  if (cacheStore) await cacheStore.init();

  const concurrency = ctx.flags.concurrency ? Number(ctx.flags.concurrency) : undefined;
  const scheduler = new Scheduler({
    concurrency,
    failFast: !ctx.flags['keep-going'],
    dryRun: Boolean(ctx.flags['dry-run']),
    useCache,
    cacheStore,
    cwd,
    env: workflow.env ?? {},
    vars: workflow.vars ?? {},
  });

  const reporterName = ctx.flags.reporter ?? 'plain';
  const reporter = createReporter(reporterName, { write: out });
  if (typeof reporter.attach === 'function') reporter.attach(scheduler);

  const summary = await scheduler.run(graph, { targets: ctx.positionals });
  reporter.report(summary);
  return summary.ok ? 0 : 1;
}

/** @param {{ flags: any, positionals: string[], cwd?: string, out?: (s: string) => void }} ctx */
export async function cmdGraph(ctx) {
  const cwd = ctx.cwd ?? process.cwd();
  const out = ctx.out ?? ((s) => process.stdout.write(`${s}\n`));
  const cfgPath = await resolveConfigPath(ctx.flags.config, cwd);
  const workflow = await loadWorkflowFile(cfgPath);
  const graph = buildWorkflowGraph(workflow);
  const format = ctx.flags.format ?? 'ascii';
  out(formatGraph(graph, format));
  return 0;
}

/** @param {{ flags: any, cwd?: string, out?: (s: string) => void }} ctx */
export async function cmdList(ctx) {
  const cwd = ctx.cwd ?? process.cwd();
  const out = ctx.out ?? ((s) => process.stdout.write(`${s}\n`));
  const cfgPath = await resolveConfigPath(ctx.flags.config, cwd);
  const workflow = await loadWorkflowFile(cfgPath);
  const graph = buildWorkflowGraph(workflow);
  const order = topologicalSort(graph);
  for (const id of order) {
    const task = graph.getNode(id) ?? {};
    const deps = graph.predecessors(id);
    const depText = deps.length ? ` [deps: ${deps.join(', ')}]` : '';
    const desc = task.description ? ` — ${task.description}` : '';
    out(`${id}${depText}${desc}`);
  }
  return 0;
}

/** @param {{ flags: any, cwd?: string, out?: (s: string) => void }} ctx */
export async function cmdValidate(ctx) {
  const cwd = ctx.cwd ?? process.cwd();
  const out = ctx.out ?? ((s) => process.stdout.write(`${s}\n`));
  const cfgPath = await resolveConfigPath(ctx.flags.config, cwd);
  const workflow = await loadWorkflowFile(cfgPath);
  const graph = buildWorkflowGraph(workflow);
  validateGraph(graph);
  const layers = executionLayers(graph);
  out(`Valid workflow: ${graph.size} task(s), ${layers.length} layer(s), acyclic.`);
  return 0;
}

/** @param {{ flags: any, positionals: string[], cwd?: string, out?: (s: string) => void }} ctx */
export async function cmdExplain(ctx) {
  const cwd = ctx.cwd ?? process.cwd();
  const out = ctx.out ?? ((s) => process.stdout.write(`${s}\n`));
  const cfgPath = await resolveConfigPath(ctx.flags.config, cwd);
  const workflow = await loadWorkflowFile(cfgPath);
  const graph = buildWorkflowGraph(workflow);
  const cacheDir = resolve(cwd, ctx.flags['cache-dir'] ?? workflow.cacheDir ?? '.forgeflow-cache');
  const cacheStore = new CacheStore(cacheDir);
  await cacheStore.init();
  const scheduler = new Scheduler({ cwd, useCache: true, cacheStore, env: workflow.env ?? {}, vars: workflow.vars ?? {} });
  const plan = await scheduler.explain(graph, { targets: ctx.positionals });
  for (const item of plan) {
    const tag = item.action === 'cache-hit' ? 'CACHE' : 'RUN  ';
    out(`${tag} ${item.id} — ${item.reason}`);
  }
  return 0;
}
