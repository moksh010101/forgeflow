import { ConfigError } from '../errors.mjs';

/**
 * Tokenize a string containing literal text, escaped `\${...}`, and `${expr}` placeholders.
 * @param {string} input
 * @returns {Array<{ type: 'text' | 'expr', value: string }>}
 */
export function tokenizeTemplate(input) {
  /** @type {Array<{ type: 'text' | 'expr', value: string }>} */
  const tokens = [];
  let text = '';
  let i = 0;

  while (i < input.length) {
    if (input[i] === '\\' && input[i + 1] === '$' && input[i + 2] === '{') {
      text += '${';
      i += 3;
      continue;
    }
    if (input[i] === '$' && input[i + 1] === '{') {
      if (text) {
        tokens.push({ type: 'text', value: text });
        text = '';
      }
      let depth = 1;
      let j = i + 2;
      while (j < input.length && depth > 0) {
        if (input[j] === '$' && input[j + 1] === '{') {
          depth += 1;
          j += 2;
          continue;
        }
        if (input[j] === '}') {
          depth -= 1;
          if (depth === 0) break;
        }
        j += 1;
      }
      if (depth !== 0) {
        throw new ConfigError(`Unclosed interpolation expression in "${input}"`);
      }
      tokens.push({ type: 'expr', value: input.slice(i + 2, j).trim() });
      i = j + 1;
      continue;
    }
    text += input[i];
    i += 1;
  }

  if (text) tokens.push({ type: 'text', value: text });
  return tokens;
}

/**
 * Read a value from a nested object using dot-separated path segments.
 * @param {Record<string, any>} obj
 * @param {string[]} path
 * @returns {unknown}
 */
function getByPath(obj, path) {
  let cursor = obj;
  for (const key of path) {
    if (cursor === null || cursor === undefined || typeof cursor !== 'object') {
      return undefined;
    }
    cursor = cursor[key];
  }
  return cursor;
}

/**
 * Resolve a single expression path against `{ env, vars, tasks, matrix }`.
 * @param {string} exprPath
 * @param {{ env?: Record<string, string | undefined>, vars?: Record<string, any>, tasks?: Record<string, any>, matrix?: Record<string, any> }} ctx
 * @returns {unknown}
 */
function resolvePath(exprPath, ctx) {
  const env = ctx.env ?? process.env;
  const vars = ctx.vars ?? {};
  const tasks = ctx.tasks ?? {};
  const matrix = ctx.matrix ?? {};

  if (exprPath.startsWith('env.')) {
    return env[exprPath.slice(4)];
  }
  if (exprPath.startsWith('vars.')) {
    return getByPath(vars, exprPath.slice(5).split('.'));
  }
  if (exprPath.startsWith('matrix.')) {
    return getByPath(matrix, exprPath.slice(7).split('.'));
  }
  if (exprPath.startsWith('task.')) {
    const rest = exprPath.slice(5).split('.');
    if (rest.length >= 2) {
      const [taskId, ...fieldPath] = rest;
      return getByPath(tasks[taskId] ?? {}, fieldPath);
    }
  }
  return getByPath(vars, exprPath.split('.'));
}

/**
 * Interpolate a single template string using `${env.VAR}`, `${vars.key}`, `${task.id.output}`,
 * and default fallback `${env.FOO:-bar}` syntax.
 * @param {string} template
 * @param {{ env?: Record<string, string | undefined>, vars?: Record<string, any>, tasks?: Record<string, any>, matrix?: Record<string, any> }} [ctx]
 * @param {{ strict?: boolean, _stack?: Set<string> }} [options]
 * @returns {string}
 */
export function interpolateString(template, ctx = {}, options = {}) {
  const tokens = tokenizeTemplate(template);
  const stack = options._stack ?? new Set();
  let out = '';

  for (const token of tokens) {
    if (token.type === 'text') {
      out += token.value;
      continue;
    }
    const rawExpr = token.value;
    const defaultIdx = rawExpr.indexOf(':-');
    const exprPath = (defaultIdx === -1 ? rawExpr : rawExpr.slice(0, defaultIdx)).trim();
    const fallbackRaw = defaultIdx === -1 ? undefined : rawExpr.slice(defaultIdx + 2);

    if (stack.has(exprPath)) {
      throw new ConfigError(`Circular interpolation reference detected: "${exprPath}"`);
    }

    let value = resolvePath(exprPath, ctx);
    if (value === undefined || value === null || value === '') {
      if (fallbackRaw !== undefined) {
        out += interpolateString(fallbackRaw, ctx, { ...options, _stack: new Set([...stack, exprPath]) });
        continue;
      }
      if (options.strict) {
        throw new ConfigError(`Unresolved template variable: "\${${exprPath}}"`);
      }
      continue;
    }

    if (typeof value === 'string' && value.includes('${')) {
      const nextStack = new Set(stack);
      nextStack.add(exprPath);
      value = interpolateString(value, ctx, { ...options, _stack: nextStack });
    }
    out += String(value);
  }

  return out;
}

/**
 * Recursively interpolate all strings in an object or array.
 * @template T
 * @param {T} value
 * @param {{ env?: Record<string, string | undefined>, vars?: Record<string, any>, tasks?: Record<string, any>, matrix?: Record<string, any> }} [ctx]
 * @param {{ strict?: boolean }} [options]
 * @returns {T}
 */
export function interpolateDeep(value, ctx = {}, options = {}) {
  if (typeof value === 'string') {
    return /** @type {T} */ (interpolateString(value, ctx, options));
  }
  if (Array.isArray(value)) {
    return /** @type {T} */ (value.map((item) => interpolateDeep(item, ctx, options)));
  }
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    /** @type {Record<string, unknown>} */
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = interpolateDeep(v, ctx, options);
    }
    return /** @type {T} */ (out);
  }
  return value;
}

/**
 * Validate a vars dictionary to ensure there are no self-referencing or cyclic templates.
 * @param {Record<string, unknown>} vars
 * @returns {string[] | null}
 */
export function findInterpolationCycle(vars) {
  /** @type {Map<string, string[]>} */
  const deps = new Map();
  for (const [key, val] of Object.entries(vars)) {
    if (typeof val !== 'string') continue;
    const refs = [];
    for (const tok of tokenizeTemplate(val)) {
      if (tok.type !== 'expr') continue;
      const exprPath = tok.value.split(':-')[0].trim();
      if (exprPath.startsWith('vars.')) {
        refs.push(exprPath.slice(5).split('.')[0]);
      } else if (!exprPath.includes('.')) {
        refs.push(exprPath);
      }
    }
    deps.set(key, refs);
  }

  /** @type {Set<string>} */
  const visiting = new Set();
  /** @type {Set<string>} */
  const visited = new Set();
  /** @type {string[]} */
  const stack = [];

  /** @param {string} node */
  function dfs(node) {
    visiting.add(node);
    stack.push(node);
    for (const next of deps.get(node) ?? []) {
      if (visiting.has(next)) {
        return [...stack.slice(stack.indexOf(next)), next];
      }
      if (!visited.has(next) && deps.has(next)) {
        const found = dfs(next);
        if (found) return found;
      }
    }
    stack.pop();
    visiting.delete(node);
    visited.add(node);
    return null;
  }

  for (const key of deps.keys()) {
    if (!visited.has(key)) {
      const cycle = dfs(key);
      if (cycle) return cycle;
    }
  }
  return null;
}
