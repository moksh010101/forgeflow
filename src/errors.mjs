/**
 * @typedef {Object} ErrorOptions
 * @property {string} [code]
 * @property {Record<string, unknown>} [context]
 * @property {string} [suggestion]
 * @property {unknown} [cause]
 */

/**
 * Base error class for all forgeflow errors.
 */
export class ForgeFlowError extends Error {
  /**
   * @param {string} message
   * @param {ErrorOptions} [options]
   */
  constructor(message, options = {}) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = new.target.name;
    /** @type {string} */
    this.code = options.code ?? 'FORGEFLOW_ERROR';
    /** @type {Record<string, unknown>} */
    this.context = options.context ? { ...options.context } : {};
    /** @type {string | undefined} */
    this.suggestion = options.suggestion;
  }

  /**
   * Serialize the error into a plain JSON-friendly object.
   * @returns {Record<string, unknown>}
   */
  toJSON() {
    /** @type {Record<string, unknown>} */
    const out = {
      name: this.name,
      code: this.code,
      message: this.message,
    };
    if (Object.keys(this.context).length > 0) {
      out.context = this.context;
    }
    if (this.suggestion) {
      out.suggestion = this.suggestion;
    }
    if (this.cause instanceof Error) {
      out.cause = {
        name: this.cause.name,
        message: this.cause.message,
      };
    } else if (this.cause !== undefined) {
      out.cause = String(this.cause);
    }
    return out;
  }
}

/**
 * Error raised when parsing or loading workflow configuration fails.
 */
export class ConfigError extends ForgeFlowError {
  /**
   * @param {string} message
   * @param {ErrorOptions & { file?: string, line?: number, column?: number }} [options]
   */
  constructor(message, options = {}) {
    const context = { ...options.context };
    if (options.file !== undefined) context.file = options.file;
    if (options.line !== undefined) context.line = options.line;
    if (options.column !== undefined) context.column = options.column;
    super(message, { ...options, code: options.code ?? 'CONFIG_ERROR', context });
    this.file = options.file;
    this.line = options.line;
    this.column = options.column;
  }
}

/**
 * Error raised for invalid graph structure or missing nodes/edges.
 */
export class GraphError extends ForgeFlowError {
  /**
   * @param {string} message
   * @param {ErrorOptions} [options]
   */
  constructor(message, options = {}) {
    super(message, { ...options, code: options.code ?? 'GRAPH_ERROR' });
  }
}

/**
 * Error raised when a dependency cycle is detected in a DAG.
 */
export class CycleError extends GraphError {
  /**
   * @param {string[]} cycle
   * @param {ErrorOptions} [options]
   */
  constructor(cycle, options = {}) {
    const trace = cycle.join(' -> ');
    super(`Dependency cycle detected: ${trace}`, {
      ...options,
      code: options.code ?? 'CYCLE_ERROR',
      context: { ...options.context, cycle: [...cycle] },
      suggestion: options.suggestion ?? 'Remove one of the dependencies in the cycle to restore a DAG.',
    });
    /** @type {string[]} */
    this.cycle = [...cycle];
  }
}

/**
 * Error raised when workflow or task schema validation fails.
 */
export class ValidationError extends ForgeFlowError {
  /**
   * @param {string} message
   * @param {ErrorOptions & { issues?: Array<{ path: string, message: string, suggestion?: string }> }} [options]
   */
  constructor(message, options = {}) {
    const issues = options.issues ? [...options.issues] : [];
    super(message, {
      ...options,
      code: options.code ?? 'VALIDATION_ERROR',
      context: { ...options.context, issues },
    });
    /** @type {Array<{ path: string, message: string, suggestion?: string }>} */
    this.issues = issues;
  }
}

/**
 * Error raised when a task fails during execution.
 */
export class ExecutionError extends ForgeFlowError {
  /**
   * @param {string} message
   * @param {ErrorOptions & { taskId?: string, exitCode?: number | null, signal?: string | null, stderr?: string }} [options]
   */
  constructor(message, options = {}) {
    const context = { ...options.context };
    if (options.taskId !== undefined) context.taskId = options.taskId;
    if (options.exitCode !== undefined) context.exitCode = options.exitCode;
    if (options.signal !== undefined) context.signal = options.signal;
    super(message, { ...options, code: options.code ?? 'EXECUTION_ERROR', context });
    this.taskId = options.taskId;
    this.exitCode = options.exitCode ?? null;
    this.signal = options.signal ?? null;
    this.stderr = options.stderr ?? '';
  }
}

/**
 * Error raised when a task exceeds its configured timeout.
 */
export class TimeoutError extends ExecutionError {
  /**
   * @param {string} message
   * @param {ErrorOptions & { taskId?: string, timeoutMs?: number }} [options]
   */
  constructor(message, options = {}) {
    super(message, {
      ...options,
      code: options.code ?? 'TIMEOUT_ERROR',
      context: {
        ...options.context,
        ...(options.timeoutMs !== undefined ? { timeoutMs: options.timeoutMs } : {}),
      },
      suggestion: options.suggestion ?? 'Increase the task timeout or optimize the command.',
    });
    this.timeoutMs = options.timeoutMs;
  }
}

/**
 * Error raised when content-addressed cache operations fail.
 */
export class CacheError extends ForgeFlowError {
  /**
   * @param {string} message
   * @param {ErrorOptions} [options]
   */
  constructor(message, options = {}) {
    super(message, { ...options, code: options.code ?? 'CACHE_ERROR' });
  }
}

/**
 * Format an error (including cause chains, validation issues, and suggestions) for display.
 * @param {unknown} err
 * @param {{ includeStack?: boolean }} [options]
 * @returns {string}
 */
export function formatError(err, options = {}) {
  if (!(err instanceof Error)) {
    return `Error: ${String(err)}`;
  }

  const lines = [];
  if (err instanceof ForgeFlowError) {
    lines.push(`[${err.code}] ${err.name}: ${err.message}`);
    if (err instanceof ValidationError && err.issues.length > 0) {
      for (const issue of err.issues) {
        const hint = issue.suggestion ? ` (${issue.suggestion})` : '';
        lines.push(`  - ${issue.path}: ${issue.message}${hint}`);
      }
    }
    if (err.suggestion) {
      lines.push(`  Hint: ${err.suggestion}`);
    }
    if (Object.keys(err.context).length > 0 && !(err instanceof ValidationError)) {
      const ctxParts = [];
      for (const [k, v] of Object.entries(err.context)) {
        if (k === 'cycle' && Array.isArray(v)) continue;
        ctxParts.push(`${k}=${JSON.stringify(v)}`);
      }
      if (ctxParts.length > 0) {
        lines.push(`  Context: ${ctxParts.join(', ')}`);
      }
    }
  } else {
    lines.push(`${err.name}: ${err.message}`);
  }

  let current = err.cause;
  let depth = 0;
  while (current !== undefined && depth < 5) {
    if (current instanceof Error) {
      lines.push(`  Caused by: ${current.name}: ${current.message}`);
      current = current.cause;
    } else {
      lines.push(`  Caused by: ${String(current)}`);
      break;
    }
    depth += 1;
  }

  if (options.includeStack && err.stack) {
    lines.push(err.stack);
  }
  return lines.join('\n');
}
