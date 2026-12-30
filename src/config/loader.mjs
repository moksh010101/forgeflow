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
