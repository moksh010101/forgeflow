import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { ConfigError } from '../errors.mjs';
import { DirectedGraph } from '../graph/dag.mjs';
import { parseWorkflowConfig } from './parser.mjs';
import { assertValidWorkflow } from './schema.mjs';
import { expandTaskMatrices } from './matrix.mjs';
import { interpolateDeep } from './interpolate.mjs';

/**
 * Deeply merge two workflow configuration objects (right overrides left).
 * @param {Record<string, any>} base
 * @param {Record<string, any>} override
 * @returns {Record<string, any>}
 */
export function mergeWorkflows(base, override) {
  /** @type {Record<string, any>} */
  const out = { ...base, ...override };
  out.env = { ...(base.env ?? {}), ...(override.env ?? {}) };
  out.vars = { ...(base.vars ?? {}), ...(override.vars ?? {}) };
  out.defaults = { ...(base.defaults ?? {}), ...(override.defaults ?? {}) };
  /** @type {Record<string, any>} */
  const mergedTasks = {};
  const baseTasks = base.tasks ?? {};
  const overTasks = override.tasks ?? {};
  for (const id of new Set([...Object.keys(baseTasks), ...Object.keys(overTasks)])) {
    if (baseTasks[id] && overTasks[id]) {
      mergedTasks[id] = {
        ...baseTasks[id],
        ...overTasks[id],
        env: { ...(baseTasks[id].env ?? {}), ...(overTasks[id].env ?? {}) },
      };
    } else {
      mergedTasks[id] = { ...(overTasks[id] ?? baseTasks[id]) };
    }
  }
  out.tasks = mergedTasks;
  return out;
}

/**
 * Apply workflow-level `defaults` onto every task without overriding explicit task fields.
 * @param {Record<string, any>} workflow
 * @returns {Record<string, any>}
 */
export function applyDefaults(workflow) {
  const defaults = workflow.defaults ?? {};
  const wfEnv = workflow.env ?? {};
  /** @type {Record<string, any>} */
  const tasks = {};
  for (const [id, task] of Object.entries(workflow.tasks ?? {})) {
    tasks[id] = {
      ...defaults,
      ...task,
      env: { ...wfEnv, ...(defaults.env ?? {}), ...(task.env ?? {}) },
    };
  }
  return { ...workflow, tasks };
}

/**
 * Load a raw workflow file and resolve `extends` inheritance chains with cycle detection.
 * @param {string} filePath
 * @param {Set<string>} [seen]
 * @returns {Promise<Record<string, any>>}
 */
async function loadWithExtends(filePath, seen = new Set()) {
  const abs = resolve(filePath);
  if (seen.has(abs)) {
    throw new ConfigError(`Circular extends chain detected involving "${abs}"`, { file: abs });
  }
  seen.add(abs);
  let raw;
  try {
    raw = await readFile(abs, 'utf8');
  } catch (err) {
    throw new ConfigError(`Failed to read workflow file: "${abs}"`, { file: abs, cause: err });
  }
  const parsed = parseWorkflowConfig(raw, abs);
  const baseDir = dirname(abs);

  /** @type {Record<string, any>} */
  let merged = {};
  if (parsed.extends) {
    const bases = Array.isArray(parsed.extends) ? parsed.extends : [parsed.extends];
    for (const rel of bases) {
      const parentPath = resolve(baseDir, rel);
      const parent = await loadWithExtends(parentPath, new Set(seen));
      merged = mergeWorkflows(merged, parent);
    }
  }
  merged = mergeWorkflows(merged, parsed);
  delete merged.extends;
  return merged;
}

/**
 * Merge modular workflow fragments listed in `includes`.
 * @param {Record<string, any>} workflow
 * @param {string} baseDir
 * @param {Set<string>} seen
 * @returns {Promise<Record<string, any>>}
 */
async function resolveIncludes(workflow, baseDir, seen) {
  if (!Array.isArray(workflow.includes) || workflow.includes.length === 0) {
    return workflow;
  }
  let merged = { ...workflow };
  for (const rel of workflow.includes) {
    const incPath = resolve(baseDir, rel);
    const fragment = await loadWithExtends(incPath, new Set(seen));
    merged = mergeWorkflows(merged, fragment);
  }
  delete merged.includes;
  return merged;
}

/**
 * Normalize a workflow object: apply defaults, expand matrices, interpolate strings,
 * validate schema, and build its DirectedGraph.
 * @param {Record<string, any>} raw
 * @param {{ env?: Record<string, string | undefined>, validate?: boolean, strictInterpolate?: boolean }} [options]
 * @returns {{ workflow: Record<string, any>, graph: DirectedGraph<Record<string, any>> }}
 */
export function normalizeWorkflow(raw, options = {}) {
  const withDefaults = applyDefaults(raw);
  const env = { ...(withDefaults.env ?? {}), ...(options.env ?? process.env) };
  const vars = withDefaults.vars ?? {};
  const expandedTasks = expandTaskMatrices(withDefaults.tasks ?? {});
  const interpolatedTasks = /** @type {Record<string, Record<string, any>>} */ ({});

  for (const [id, task] of Object.entries(expandedTasks)) {
    const ctx = { env, vars, matrix: task._matrix ?? {} };
    interpolatedTasks[id] = {
      ...task,
      ...(typeof task.cmd === 'string' || Array.isArray(task.cmd)
        ? { cmd: interpolateDeep(task.cmd, ctx, { strict: options.strictInterpolate }) }
        : {}),
      ...(task.cwd ? { cwd: interpolateDeep(task.cwd, ctx, { strict: options.strictInterpolate }) } : {}),
      env: interpolateDeep(task.env ?? {}, ctx, { strict: options.strictInterpolate }),
    };
  }

  const workflow = {
    version: withDefaults.version ?? 1,
    name: withDefaults.name ?? 'default',
    description: withDefaults.description,
    env: withDefaults.env ?? {},
    vars,
    cache: withDefaults.cache ?? true,
    concurrency: withDefaults.concurrency,
    plugins: withDefaults.plugins ?? [],
    tasks: interpolatedTasks,
  };

  if (options.validate !== false) {
    assertValidWorkflow(workflow);
  }
  const graph = DirectedGraph.fromTasks(workflow.tasks);
  return { workflow, graph };
}

/**
 * Load, merge (`extends` + `includes`), normalize, and validate a workflow file.
 * @param {string} filePath
 * @param {{ env?: Record<string, string | undefined>, validate?: boolean, strictInterpolate?: boolean }} [options]
 * @returns {Promise<{ file: string, cwd: string, workflow: Record<string, any>, graph: DirectedGraph<Record<string, any>> }>}
 */
export async function loadWorkflowFile(filePath, options = {}) {
  const abs = resolve(filePath);
  const cwd = dirname(abs);
  const base = await loadWithExtends(abs, new Set());
  const withIncludes = await resolveIncludes(base, cwd, new Set([abs]));
  const { workflow, graph } = normalizeWorkflow(withIncludes, options);
  return { file: abs, cwd, workflow, graph };
}
