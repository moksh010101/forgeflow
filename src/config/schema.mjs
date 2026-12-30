import { ValidationError } from '../errors.mjs';
import { tryParseDuration } from '../utils/duration.mjs';

/**
 * Compute Levenshtein edit distance between two strings.
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
export function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const prev = new Array(n + 1);
  const curr = new Array(n + 1);
  for (let j = 0; j <= n; j += 1) prev[j] = j;

  for (let i = 1; i <= m; i += 1) {
    curr[0] = i;
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= n; j += 1) prev[j] = curr[j];
  }
  return prev[n];
}

/**
 * Return the closest valid candidate key when edit distance is small enough.
 * @param {string} unknown
 * @param {string[]} candidates
 * @returns {string | undefined}
 */
export function suggestClosestKey(unknown, candidates) {
  let best;
  let bestDist = Infinity;
  for (const candidate of candidates) {
    const dist = levenshtein(unknown.toLowerCase(), candidate.toLowerCase());
    if (dist < bestDist) {
      bestDist = dist;
      best = candidate;
    }
  }
  const maxDist = Math.max(2, Math.floor(unknown.length / 2));
  return best && bestDist <= maxDist ? `did you mean "${best}"?` : undefined;
}

export const WORKFLOW_KEYS = [
  'version',
  'name',
  'description',
  'extends',
  'includes',
  'env',
  'vars',
  'defaults',
  'cache',
  'plugins',
  'concurrency',
  'tasks',
];

export const TASK_KEYS = [
  'cmd',
  'run',
  'description',
  'deps',
  'inputs',
  'outputs',
  'env',
  'cwd',
  'timeout',
  'retry',
  'if',
  'cache',
  'matrix',
  'shell',
  'tags',
  'continueOnError',
  'weight',
];

/**
 * Validate top-level workflow properties and push issues into the accumulator.
 * @param {Record<string, any>} workflow
 * @param {Array<{ path: string, message: string, suggestion?: string }>} issues
 */
function validateTopLevel(workflow, issues) {
  if (workflow.version !== undefined && workflow.version !== 1 && workflow.version !== '1') {
    issues.push({
      path: 'version',
      message: `Unsupported workflow version: ${JSON.stringify(workflow.version)} (expected 1)`,
    });
  }
  if (workflow.name !== undefined && (typeof workflow.name !== 'string' || !workflow.name.trim())) {
    issues.push({ path: 'name', message: 'Workflow name must be a non-empty string' });
  }
  if (workflow.env !== undefined && (typeof workflow.env !== 'object' || Array.isArray(workflow.env) || !workflow.env)) {
    issues.push({ path: 'env', message: 'env must be an object mapping variable names to values' });
  }
  if (workflow.vars !== undefined && (typeof workflow.vars !== 'object' || Array.isArray(workflow.vars) || !workflow.vars)) {
    issues.push({ path: 'vars', message: 'vars must be an object' });
  }
  if (workflow.concurrency !== undefined && (!Number.isInteger(workflow.concurrency) || workflow.concurrency < 1)) {
    issues.push({ path: 'concurrency', message: 'concurrency must be a positive integer' });
  }
  if (!workflow.tasks || typeof workflow.tasks !== 'object' || Array.isArray(workflow.tasks)) {
    issues.push({ path: 'tasks', message: 'Workflow must define a tasks object' });
  }
}

/**
 * Validate a single task definition.
 * @param {string} taskId
 * @param {any} task
 * @param {Array<{ path: string, message: string, suggestion?: string }>} issues
 */
function validateTask(taskId, task, issues) {
  const base = `tasks.${taskId}`;
  if (!task || typeof task !== 'object' || Array.isArray(task)) {
    issues.push({ path: base, message: 'Task definition must be an object' });
    return;
  }
  if (task.cmd === undefined && task.run === undefined) {
    issues.push({ path: base, message: 'Task must specify either "cmd" or "run"' });
  }
  if (task.cmd !== undefined && typeof task.cmd !== 'string' && !Array.isArray(task.cmd)) {
    issues.push({ path: `${base}.cmd`, message: 'cmd must be a string or array of strings' });
  }
  if (task.run !== undefined && typeof task.run !== 'function') {
    issues.push({ path: `${base}.run`, message: 'run must be a JavaScript function' });
  }
  if (task.deps !== undefined && (!Array.isArray(task.deps) || !task.deps.every((d) => typeof d === 'string'))) {
    issues.push({ path: `${base}.deps`, message: 'deps must be an array of task id strings' });
  }
  if (task.inputs !== undefined && (!Array.isArray(task.inputs) || !task.inputs.every((s) => typeof s === 'string'))) {
    issues.push({ path: `${base}.inputs`, message: 'inputs must be an array of glob strings' });
  }
  if (task.outputs !== undefined && (!Array.isArray(task.outputs) || !task.outputs.every((s) => typeof s === 'string'))) {
    issues.push({ path: `${base}.outputs`, message: 'outputs must be an array of path strings' });
  }
  if (task.timeout !== undefined && tryParseDuration(task.timeout) === null) {
    issues.push({ path: `${base}.timeout`, message: `Invalid timeout duration: ${JSON.stringify(task.timeout)}` });
  }
  if (task.retry !== undefined) {
    if (typeof task.retry === 'number') {
      if (!Number.isInteger(task.retry) || task.retry < 0) {
        issues.push({ path: `${base}.retry`, message: 'retry count must be a non-negative integer' });
      }
    } else if (typeof task.retry === 'object' && task.retry !== null && !Array.isArray(task.retry)) {
      if (task.retry.attempts !== undefined && (!Number.isInteger(task.retry.attempts) || task.retry.attempts < 0)) {
        issues.push({ path: `${base}.retry.attempts`, message: 'retry.attempts must be a non-negative integer' });
      }
      if (task.retry.delay !== undefined && tryParseDuration(task.retry.delay) === null) {
        issues.push({ path: `${base}.retry.delay`, message: `Invalid retry.delay: ${JSON.stringify(task.retry.delay)}` });
      }
    } else {
      issues.push({ path: `${base}.retry`, message: 'retry must be a number or config object' });
    }
  }
}

/**
 * Check an object for unknown keys and record "did you mean?" suggestions.
 * @param {Record<string, any>} obj
 * @param {string[]} allowed
 * @param {string} prefix
 * @param {Array<{ path: string, message: string, suggestion?: string }>} issues
 */
function checkUnknownKeys(obj, allowed, prefix, issues) {
  const allowedSet = new Set(allowed);
  for (const key of Object.keys(obj)) {
    if (key.startsWith('_')) continue;
    if (!allowedSet.has(key)) {
      const path = prefix ? `${prefix}.${key}` : key;
      issues.push({
        path,
        message: `Unknown configuration key "${key}"`,
        suggestion: suggestClosestKey(key, allowed),
      });
    }
  }
}

/**
 * Validate cache configuration block.
 * @param {any} cache
 * @param {Array<{ path: string, message: string, suggestion?: string }>} issues
 */
function validateCacheConfig(cache, issues) {
  if (typeof cache === 'boolean') return;
  if (!cache || typeof cache !== 'object' || Array.isArray(cache)) {
    issues.push({ path: 'cache', message: 'cache must be a boolean or object' });
    return;
  }
  if (cache.dir !== undefined && typeof cache.dir !== 'string') {
    issues.push({ path: 'cache.dir', message: 'cache.dir must be a string path' });
  }
  if (cache.maxSizeBytes !== undefined && (typeof cache.maxSizeBytes !== 'number' || cache.maxSizeBytes < 0)) {
    issues.push({ path: 'cache.maxSizeBytes', message: 'cache.maxSizeBytes must be a non-negative number' });
  }
}

/**
 * Validate a parsed workflow definition. Returns issues array without throwing.
 * @param {any} workflow
 * @returns {{ valid: boolean, issues: Array<{ path: string, message: string, suggestion?: string }> }}
 */
export function validateWorkflow(workflow) {
  /** @type {Array<{ path: string, message: string, suggestion?: string }>} */
  const issues = [];
  if (!workflow || typeof workflow !== 'object' || Array.isArray(workflow)) {
    return { valid: false, issues: [{ path: '', message: 'Workflow must be an object' }] };
  }

  checkUnknownKeys(workflow, WORKFLOW_KEYS, '', issues);
  validateTopLevel(workflow, issues);
  if (workflow.cache !== undefined) validateCacheConfig(workflow.cache, issues);

  if (workflow.tasks && typeof workflow.tasks === 'object' && !Array.isArray(workflow.tasks)) {
    const taskIds = Object.keys(workflow.tasks);
    const taskSet = new Set(taskIds);
    for (const [id, task] of Object.entries(workflow.tasks)) {
      if (task && typeof task === 'object' && !Array.isArray(task)) {
        checkUnknownKeys(task, TASK_KEYS, `tasks.${id}`, issues);
      }
      validateTask(id, task, issues);
      if (task && Array.isArray(task.deps)) {
        for (const dep of task.deps) {
          if (typeof dep === 'string' && !taskSet.has(dep)) {
            issues.push({
              path: `tasks.${id}.deps`,
              message: `Unknown dependency "${dep}"`,
              suggestion: suggestClosestKey(dep, taskIds),
            });
          }
        }
      }
    }
  }

  return { valid: issues.length === 0, issues };
}

/**
 * Validate a workflow and throw ValidationError when any issue exists.
 * @param {any} workflow
 */
export function assertValidWorkflow(workflow) {
  const result = validateWorkflow(workflow);
  if (!result.valid) {
    throw new ValidationError(`Workflow validation failed with ${result.issues.length} issue(s)`, {
      issues: result.issues,
    });
  }
}
