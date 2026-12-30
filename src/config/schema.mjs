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
