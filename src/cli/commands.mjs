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
  const loaded = await loadWorkflowFile(cfgPath);
  const workflow = loaded.workflow ?? loaded;
  const graph = loaded.graph ?? buildWorkflowGraph(workflow);
  const useCache = !ctx.flags['no-cache'];
  const cacheDir = resolve(cwd, ctx.flags['cache-dir'] ?? workflow.cache?.dir ?? '.forgeflow-cache');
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
  const loaded = await loadWorkflowFile(cfgPath);
  const graph = loaded.graph ?? buildWorkflowGraph(loaded.workflow ?? loaded);
  const format = ctx.flags.format ?? 'ascii';
  out(formatGraph(graph, format));
  return 0;
}

/** @param {{ flags: any, cwd?: string, out?: (s: string) => void }} ctx */
export async function cmdList(ctx) {
  const cwd = ctx.cwd ?? process.cwd();
  const out = ctx.out ?? ((s) => process.stdout.write(`${s}\n`));
  const cfgPath = await resolveConfigPath(ctx.flags.config, cwd);
  const loaded = await loadWorkflowFile(cfgPath);
  const graph = loaded.graph ?? buildWorkflowGraph(loaded.workflow ?? loaded);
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
  const loaded = await loadWorkflowFile(cfgPath);
  const graph = loaded.graph ?? buildWorkflowGraph(loaded.workflow ?? loaded);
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
  const loaded = await loadWorkflowFile(cfgPath);
  const workflow = loaded.workflow ?? loaded;
  const graph = loaded.graph ?? buildWorkflowGraph(workflow);
  const cacheDir = resolve(cwd, ctx.flags['cache-dir'] ?? workflow.cache?.dir ?? '.forgeflow-cache');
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

/** @param {{ flags: any, positionals: string[], cwd?: string, out?: (s: string) => void }} ctx */
export async function cmdCache(ctx) {
  const cwd = ctx.cwd ?? process.cwd();
  const out = ctx.out ?? ((s) => process.stdout.write(`${s}\n`));
  const action = ctx.positionals[0] ?? 'stats';
  const cacheDir = resolve(cwd, ctx.flags['cache-dir'] ?? '.forgeflow-cache');
  const store = new CacheStore(cacheDir);
  await store.init();
  if (action === 'stats') {
    const st = await store.stats();
    out(`Cache entries: ${st.entries}, bytes: ${st.totalBytes}, dir: ${cacheDir}`);
    return 0;
  }
  if (action === 'prune') {
    const removed = await store.prune();
    out(`Pruned ${removed} cache entr${removed === 1 ? 'y' : 'ies'}.`);
    return 0;
  }
  if (action === 'clear') {
    await store.clear();
    out(`Cleared cache at ${cacheDir}.`);
    return 0;
  }
  throw new ValidationError(`Unknown cache action "${action}". Expected: stats, prune, clear`);
}

/** @param {{ flags: any, cwd?: string, out?: (s: string) => void }} ctx */
export async function cmdMatrix(ctx) {
  const cwd = ctx.cwd ?? process.cwd();
  const out = ctx.out ?? ((s) => process.stdout.write(`${s}\n`));
  const cfgPath = await resolveConfigPath(ctx.flags.config, cwd);
  const loaded = await loadWorkflowFile(cfgPath);
  const workflow = loaded.workflow ?? loaded;
  const expanded = expandTaskMatrices(workflow.tasks ?? {});
  for (const [id, task] of Object.entries(expanded)) {
    if (task._matrix) {
      out(`${id}: ${JSON.stringify(task._matrix)}`);
    }
  }
  return 0;
}

/** @param {{ cwd?: string, out?: (s: string) => void }} ctx */
export async function cmdInit(ctx) {
  const cwd = ctx.cwd ?? process.cwd();
  const out = ctx.out ?? ((s) => process.stdout.write(`${s}\n`));
  const target = join(cwd, 'forgeflow.json');
  if (await pathExists(target)) {
    out(`Already exists: ${target}`);
    return 1;
  }
  const starter = {
    name: 'my-workflow',
    vars: { env: 'dev' },
    tasks: {
      lint: { cmd: 'echo "linting..."', description: 'Check code style' },
      test: { cmd: 'echo "testing..."', deps: ['lint'], description: 'Run test suite' },
      build: { cmd: 'echo "building..."', deps: ['test'], description: 'Build artifacts' },
    },
  };
  await atomicWriteJson(target, starter);
  out(`Created ${target}`);
  return 0;
}

/** @param {{ out?: (s: string) => void }} ctx */
export async function cmdDoctor(ctx) {
  const out = ctx.out ?? ((s) => process.stdout.write(`${s}\n`));
  const major = Number(process.versions.node.split('.')[0]);
  const nodeOk = major >= 22;
  out(`node: ${process.version} (${nodeOk ? 'ok' : 'requires >=22'})`);
  out(`platform: ${process.platform} ${process.arch}`);
  out(`cwd: ${process.cwd()}`);
  return nodeOk ? 0 : 1;
}
